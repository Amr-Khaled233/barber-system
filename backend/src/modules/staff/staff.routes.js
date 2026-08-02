import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';

import { rawPrisma, prisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden, badRequest, conflict } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { notify } from '../../services/notification.service.js';
import { changeCommission } from '../../services/commission.service.js';
import { num, parsePagination, paginated } from '../../utils/helpers.js';
import { env } from '../../config/env.js';

const router = Router();

/** Guard: the target user must live inside the caller's branch scope. */
async function loadStaffInScope(req, userId) {
  const branchIds = req.branchScope.branchIds;
  const user = await rawPrisma.user.findFirst({
    where: {
      id: userId,
      OR: [
        { primaryBranchId: { in: branchIds } },
        { memberships: { some: { branchId: { in: branchIds } } } },
      ],
    },
    include: {
      barberProfile: { include: { specialties: { include: { service: true } } } },
      memberships: { include: { branch: { select: { id: true, name: true, nameAr: true } } } },
      primaryBranch: { select: { id: true, name: true, nameAr: true, currency: true } },
    },
  });
  if (!user) throw notFound('Employee not found in your branch');
  return user;
}

function shape(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    fullNameAr: user.fullNameAr,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    primaryBranchId: user.primaryBranchId,
    primaryBranch: user.primaryBranch,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    profile: user.barberProfile
      ? {
          id: user.barberProfile.id,
          bio: user.barberProfile.bio,
          bioAr: user.barberProfile.bioAr,
          hiredAt: user.barberProfile.hiredAt,
          ratingAvg: user.barberProfile.ratingAvg,
          ratingCount: user.barberProfile.ratingCount,
          defaultCommission: num(user.barberProfile.defaultCommission),
          specialties:
            user.barberProfile.specialties?.map((s) => ({
              id: s.serviceId,
              name: s.service.name,
              nameAr: s.service.nameAr,
            })) ?? [],
        }
      : null,
  };
}

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.STAFF_VIEW),
  asyncHandler(async (req, res) => {
    const { role, status, search } = req.query;
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const branchIds = req.branchScope.branchIds;

    const where = {
      OR: [
        { primaryBranchId: { in: branchIds } },
        { memberships: { some: { branchId: { in: branchIds } } } },
      ],
      ...(role ? { role } : {}),
      ...(status ? { status } : { status: { not: 'ARCHIVED' } }),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { fullName: { contains: String(search), mode: 'insensitive' } },
                  { fullNameAr: { contains: String(search) } },
                  { email: { contains: String(search), mode: 'insensitive' } },
                  { phone: { contains: String(search) } },
                ],
              },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      rawPrisma.user.findMany({
        where,
        skip,
        take,
        orderBy: [{ status: 'asc' }, { fullName: 'asc' }],
        include: {
          barberProfile: { include: { specialties: { include: { service: true } } } },
          primaryBranch: { select: { id: true, name: true, nameAr: true, currency: true } },
        },
      }),
      rawPrisma.user.count({ where }),
    ]);

    res.json(paginated(rows.map(shape), total, { page, pageSize }));
  }),
);

// ---------------------------------------------------------------- GET /:id
router.get(
  '/:id',
  requirePermission(P.STAFF_VIEW),
  asyncHandler(async (req, res) => {
    const user = await loadStaffInScope(req, req.params.id);

    const commissionRules = await prisma.commissionRule.findMany({
      where: { barberId: user.id, effectiveTo: null },
      include: { service: { select: { id: true, name: true, nameAr: true } } },
      orderBy: { effectiveFrom: 'desc' },
    });

    res.json({
      staff: shape(user),
      commissionRules: commissionRules.map((r) => ({
        id: r.id,
        serviceId: r.serviceId,
        service: r.service,
        percent: num(r.percent),
        effectiveFrom: r.effectiveFrom,
        note: r.note,
      })),
    });
  }),
);

// -------------------------------------------- POST /  (manager adds manually)
const createStaffSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(3).max(120),
  fullNameAr: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  password: z.string().min(8).max(72).optional(),
  role: z.enum(['BRANCH_MANAGER', 'DEPUTY_MANAGER', 'BARBER', 'RECEPTIONIST']),
  branchId: z.string().uuid(),
  defaultCommission: z.coerce.number().min(0).max(100).optional(),
  specialtyIds: z.array(z.string().uuid()).optional(),
  bio: z.string().max(500).optional(),
});

router.post(
  '/',
  requirePermission(P.STAFF_CREATE),
  validate(createStaffSchema),
  asyncHandler(async (req, res) => {
    const { branchId, specialtyIds = [], defaultCommission = 40, password, ...rest } = req.body;

    if (!req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('You can only add employees to your own branch');
    }
    // A branch manager must not be able to mint another manager above them.
    if (!req.user.isSuperAdmin && rest.role === 'BRANCH_MANAGER' && req.user.role !== 'BRANCH_MANAGER') {
      throw forbidden('You cannot create a branch manager');
    }

    const email = rest.email.toLowerCase();
    if (await rawPrisma.user.findUnique({ where: { email } })) {
      throw conflict('An account with this email already exists');
    }

    const plainPassword = password ?? env.seed.defaultPassword;

    const user = await rawPrisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          ...rest,
          email,
          passwordHash: await bcrypt.hash(plainPassword, 10),
          status: 'ACTIVE',
          primaryBranchId: branchId,
          memberships: { create: { branchId, role: rest.role, isPrimary: true } },
        },
      });

      if (rest.role === 'BARBER') {
        const profile = await tx.barberProfile.create({
          data: { userId: created.id, branchId, defaultCommission, bio: req.body.bio },
        });
        if (specialtyIds.length) {
          await tx.barberSpecialty.createMany({
            data: specialtyIds.map((serviceId) => ({
              barberProfileId: profile.id,
              serviceId,
            })),
            skipDuplicates: true,
          });
        }
        await tx.commissionRule.create({
          data: {
            branchId,
            barberId: created.id,
            serviceId: null,
            percent: defaultCommission,
            createdById: req.user.id,
            note: 'Initial rate on hire',
          },
        });
      }

      return created;
    });

    await recordAudit({
      req,
      action: 'staff.create',
      entityType: 'User',
      entityId: user.id,
      branchId,
      after: { email: user.email, role: user.role, defaultCommission },
    });

    res.status(201).json({
      staff: shape(user),
      // Surfaced once so the manager can hand it over; never stored in plaintext.
      temporaryPassword: password ? undefined : plainPassword,
    });
  }),
);

// ------------------------------------------------------------- PATCH /:id
const updateStaffSchema = z.object({
  fullName: z.string().min(3).max(120).optional(),
  fullNameAr: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  avatarUrl: z.string().max(500).optional(),
  role: z.enum(['BRANCH_MANAGER', 'DEPUTY_MANAGER', 'BARBER', 'RECEPTIONIST']).optional(),
  bio: z.string().max(500).optional(),
  bioAr: z.string().max(500).optional(),
  specialtyIds: z.array(z.string().uuid()).optional(),
});

router.patch(
  '/:id',
  requirePermission(P.STAFF_UPDATE),
  validate(updateStaffSchema),
  asyncHandler(async (req, res) => {
    const before = await loadStaffInScope(req, req.params.id);
    if (before.role === 'SUPER_ADMIN' && !req.user.isSuperAdmin) {
      throw forbidden('You cannot modify the owner account');
    }

    const { specialtyIds, bio, bioAr, ...userData } = req.body;

    const user = await rawPrisma.$transaction(async (tx) => {
      const updated = Object.keys(userData).length
        ? await tx.user.update({ where: { id: before.id }, data: userData })
        : before;

      if (before.barberProfile && (bio !== undefined || bioAr !== undefined)) {
        await tx.barberProfile.update({
          where: { id: before.barberProfile.id },
          data: { ...(bio !== undefined ? { bio } : {}), ...(bioAr !== undefined ? { bioAr } : {}) },
        });
      }

      if (before.barberProfile && specialtyIds) {
        await tx.barberSpecialty.deleteMany({ where: { barberProfileId: before.barberProfile.id } });
        if (specialtyIds.length) {
          await tx.barberSpecialty.createMany({
            data: specialtyIds.map((serviceId) => ({
              barberProfileId: before.barberProfile.id,
              serviceId,
            })),
            skipDuplicates: true,
          });
        }
      }

      return updated;
    });

    await recordAudit({
      req,
      action: 'staff.update',
      entityType: 'User',
      entityId: user.id,
      branchId: before.primaryBranchId,
      before: { role: before.role, fullName: before.fullName },
      after: req.body,
    });

    res.json({ staff: shape(await loadStaffInScope(req, user.id)) });
  }),
);

// ------------------------------------- PATCH /:id/status  (suspend / restore)
router.patch(
  '/:id/status',
  requirePermission(P.STAFF_SUSPEND),
  requireConfirmation,
  validate(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']), reason: z.string().max(255).optional(), confirm: z.any().optional() })),
  asyncHandler(async (req, res) => {
    const before = await loadStaffInScope(req, req.params.id);
    if (before.id === req.user.id) throw badRequest('You cannot change your own status');
    if (before.role === 'SUPER_ADMIN') throw forbidden('The owner account cannot be suspended');

    const user = await rawPrisma.user.update({
      where: { id: before.id },
      data: { status: req.body.status },
    });

    // Suspension must take effect immediately, not at token expiry.
    if (req.body.status === 'SUSPENDED') {
      await rawPrisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await recordAudit({
      req,
      action: req.body.status === 'SUSPENDED' ? 'staff.suspend' : 'staff.reactivate',
      entityType: 'User',
      entityId: user.id,
      branchId: before.primaryBranchId,
      before: { status: before.status },
      after: { status: user.status, reason: req.body.reason },
    });

    await notify({
      userId: user.id,
      branchId: before.primaryBranchId,
      type: 'SYSTEM',
      titleEn: req.body.status === 'SUSPENDED' ? 'Account suspended' : 'Account reactivated',
      titleAr: req.body.status === 'SUSPENDED' ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب',
      bodyEn: req.body.reason,
      bodyAr: req.body.reason,
    });

    res.json({ staff: shape(user) });
  }),
);

// -------------------------------------------------------- DELETE /:id
router.delete(
  '/:id',
  requirePermission(P.STAFF_DELETE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const before = await loadStaffInScope(req, req.params.id);
    if (before.id === req.user.id) throw badRequest('You cannot delete your own account');
    if (before.role === 'SUPER_ADMIN') throw forbidden('The owner account cannot be deleted');

    const [invoices, appointments] = await Promise.all([
      rawPrisma.invoice.count({ where: { barberId: before.id } }),
      rawPrisma.appointment.count({ where: { barberId: before.id } }),
    ]);

    // Financial history must survive — archive rather than delete.
    if (invoices > 0 || appointments > 0) {
      const archived = await rawPrisma.user.update({
        where: { id: before.id },
        data: { status: 'ARCHIVED' },
      });
      await rawPrisma.refreshToken.updateMany({
        where: { userId: before.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await recordAudit({
        req,
        action: 'staff.archive',
        entityType: 'User',
        entityId: before.id,
        branchId: before.primaryBranchId,
        before: { status: before.status, invoices, appointments },
      });
      return res.json({
        success: true,
        archived: true,
        staff: shape(archived),
        message: 'Employee has history and was archived instead of deleted',
      });
    }

    await rawPrisma.user.delete({ where: { id: before.id } });
    await recordAudit({
      req,
      action: 'staff.delete',
      entityType: 'User',
      entityId: before.id,
      branchId: before.primaryBranchId,
      before: { email: before.email, role: before.role },
    });

    res.json({ success: true, archived: false });
  }),
);

// ------------------------------------------- PUT /:id/commission (per barber)
const commissionSchema = z.object({
  percent: z.coerce.number().min(0).max(100),
  serviceId: z.string().uuid().nullable().optional(),
  note: z.string().max(255).optional(),
  confirm: z.any().optional(),
});

router.put(
  '/:id/commission',
  requirePermission(P.COMMISSION_UPDATE),
  requireConfirmation,
  validate(commissionSchema),
  asyncHandler(async (req, res) => {
    const barber = await loadStaffInScope(req, req.params.id);
    if (barber.role !== 'BARBER') throw badRequest('Commission applies to barbers only');

    const branchId = barber.primaryBranchId;
    const { percent, serviceId = null, note } = req.body;

    if (serviceId) {
      const service = await rawPrisma.service.findFirst({ where: { id: serviceId, branchId } });
      if (!service) throw badRequest('Service does not belong to this branch');
    }

    const { previousPercent, newPercent } = await changeCommission({
      branchId,
      barberId: barber.id,
      serviceId,
      percent,
      createdById: req.user.id,
      note,
    });

    await recordAudit({
      req,
      action: 'commission.update',
      entityType: 'CommissionRule',
      entityId: barber.id,
      branchId,
      before: { percent: previousPercent, serviceId },
      after: { percent: newPercent, serviceId, note },
    });

    await notify({
      userId: barber.id,
      branchId,
      type: 'COMMISSION_CHANGED',
      titleEn: 'Your commission rate changed',
      titleAr: 'تم تعديل نسبة عمولتك',
      bodyEn: `New rate: ${newPercent}%${previousPercent !== null ? ` (was ${previousPercent}%)` : ''}`,
      bodyAr: `النسبة الجديدة: ${newPercent}%${previousPercent !== null ? ` (كانت ${previousPercent}%)` : ''}`,
      link: '/my/earnings',
    });

    res.json({ success: true, previousPercent, newPercent });
  }),
);

// -------------------------------------- GET /:id/commission-history (audit)
router.get(
  '/:id/commission-history',
  requirePermission(P.COMMISSION_VIEW),
  asyncHandler(async (req, res) => {
    const barber = await loadStaffInScope(req, req.params.id);

    const history = await prisma.commissionRule.findMany({
      where: { barberId: barber.id },
      include: {
        service: { select: { id: true, name: true, nameAr: true } },
        createdBy: { select: { id: true, fullName: true, fullNameAr: true } },
      },
      orderBy: { effectiveFrom: 'desc' },
    });

    res.json({
      history: history.map((r) => ({
        id: r.id,
        percent: num(r.percent),
        service: r.service,
        effectiveFrom: r.effectiveFrom,
        effectiveTo: r.effectiveTo,
        isActive: r.effectiveTo === null,
        note: r.note,
        createdBy: r.createdBy,
      })),
    });
  }),
);

// ---------------------------- POST /:id/reset-password (manager assistance)
router.post(
  '/:id/reset-password',
  requirePermission(P.STAFF_UPDATE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const target = await loadStaffInScope(req, req.params.id);
    if (target.role === 'SUPER_ADMIN' && !req.user.isSuperAdmin) {
      throw forbidden('Not permitted');
    }

    const temporaryPassword = `Bs${Math.random().toString(36).slice(2, 8)}@${Math.floor(Math.random() * 90 + 10)}`;
    await rawPrisma.user.update({
      where: { id: target.id },
      data: { passwordHash: await bcrypt.hash(temporaryPassword, 10) },
    });
    await rawPrisma.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await recordAudit({
      req,
      action: 'staff.reset_password',
      entityType: 'User',
      entityId: target.id,
      branchId: target.primaryBranchId,
    });

    res.json({ success: true, temporaryPassword });
  }),
);

export default router;
