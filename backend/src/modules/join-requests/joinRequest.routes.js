import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, badRequest, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { notify } from '../../services/notification.service.js';
import { parsePagination, paginated } from '../../utils/helpers.js';
import { env } from '../../config/env.js';

const router = Router();

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.JOIN_VIEW),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const status = req.query.status ?? 'PENDING';

    // Scoped automatically by the Prisma extension — no branch filter needed.
    const where = status === 'ALL' ? {} : { status: String(status) };

    const [items, total] = await Promise.all([
      prisma.joinRequest.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: { select: { id: true, name: true, nameAr: true } },
          reviewedBy: { select: { id: true, fullName: true, fullNameAr: true } },
        },
      }),
      prisma.joinRequest.count({ where }),
    ]);

    res.json(paginated(items, total, { page, pageSize }));
  }),
);

// ------------------------------------------------------------- GET /count
router.get(
  '/count',
  requirePermission(P.JOIN_VIEW),
  asyncHandler(async (_req, res) => {
    const pending = await prisma.joinRequest.count({ where: { status: 'PENDING' } });
    res.json({ pending });
  }),
);

// ---------------------------------------------------------- POST /:id/approve
const approveSchema = z.object({
  role: z.enum(['BARBER', 'RECEPTIONIST', 'DEPUTY_MANAGER']).default('BARBER'),
  defaultCommission: z.coerce.number().min(0).max(100).default(40),
  specialtyIds: z.array(z.string().uuid()).optional(),
  confirm: z.any().optional(),
});

router.post(
  '/:id/approve',
  requirePermission(P.JOIN_REVIEW),
  requireConfirmation,
  validate(approveSchema),
  asyncHandler(async (req, res) => {
    const request = await prisma.joinRequest.findFirst({
      where: { id: req.params.id },
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });
    if (!request) throw notFound('Join request not found in your branch');
    if (request.status !== 'PENDING') throw badRequest('This request was already reviewed');

    const { role, defaultCommission, specialtyIds = [] } = req.body;
    const branchId = request.branchId;

    const result = await rawPrisma.$transaction(async (tx) => {
      // The applicant may already have a PENDING account (self-signup) or not
      // (manager entered them by hand) — handle both.
      let user = request.userId
        ? await tx.user.findUnique({ where: { id: request.userId } })
        : await tx.user.findUnique({ where: { email: request.email } });

      let temporaryPassword;

      if (user) {
        user = await tx.user.update({
          where: { id: user.id },
          data: { status: 'ACTIVE', role, primaryBranchId: branchId },
        });
      } else {
        temporaryPassword = env.seed.defaultPassword;
        user = await tx.user.create({
          data: {
            email: request.email.toLowerCase(),
            passwordHash: await bcrypt.hash(temporaryPassword, 10),
            fullName: request.fullName,
            phone: request.phone,
            role,
            status: 'ACTIVE',
            primaryBranchId: branchId,
          },
        });
      }

      await tx.branchMember.upsert({
        where: { userId_branchId: { userId: user.id, branchId } },
        update: { role, isPrimary: true },
        create: { userId: user.id, branchId, role, isPrimary: true },
      });

      if (role === 'BARBER') {
        const profile = await tx.barberProfile.upsert({
          where: { userId: user.id },
          update: { branchId, defaultCommission },
          create: { userId: user.id, branchId, defaultCommission },
        });
        if (specialtyIds.length) {
          await tx.barberSpecialty.createMany({
            data: specialtyIds.map((serviceId) => ({ barberProfileId: profile.id, serviceId })),
            skipDuplicates: true,
          });
        }
        await tx.commissionRule.create({
          data: {
            branchId,
            barberId: user.id,
            serviceId: null,
            percent: defaultCommission,
            createdById: req.user.id,
            note: 'Initial rate on approval',
          },
        });
      }

      const updatedRequest = await tx.joinRequest.update({
        where: { id: request.id },
        data: {
          status: 'APPROVED',
          userId: user.id,
          reviewedById: req.user.id,
          reviewedAt: new Date(),
        },
      });

      return { user, request: updatedRequest, temporaryPassword };
    });

    await recordAudit({
      req,
      action: 'join_request.approve',
      entityType: 'JoinRequest',
      entityId: request.id,
      branchId,
      before: { status: 'PENDING', applicant: request.email },
      after: { status: 'APPROVED', userId: result.user.id, role, defaultCommission },
    });

    await notify({
      userId: result.user.id,
      branchId,
      type: 'JOIN_APPROVED',
      titleEn: 'Welcome aboard!',
      titleAr: 'أهلاً بك معنا!',
      bodyEn: `Your application to ${request.branch.name} was approved. Your commission is ${defaultCommission}%.`,
      bodyAr: `تم قبول طلب انضمامك لفرع ${request.branch.nameAr}. نسبتك ${defaultCommission}%.`,
      link: '/dashboard',
    });

    res.json({
      success: true,
      request: result.request,
      userId: result.user.id,
      temporaryPassword: result.temporaryPassword,
    });
  }),
);

// ----------------------------------------------------------- POST /:id/reject
router.post(
  '/:id/reject',
  requirePermission(P.JOIN_REVIEW),
  requireConfirmation,
  validate(z.object({ reason: z.string().max(255).optional(), confirm: z.any().optional() })),
  asyncHandler(async (req, res) => {
    const request = await prisma.joinRequest.findFirst({
      where: { id: req.params.id },
      include: { branch: { select: { name: true, nameAr: true } } },
    });
    if (!request) throw notFound('Join request not found in your branch');
    if (request.status !== 'PENDING') throw badRequest('This request was already reviewed');

    const updated = await prisma.joinRequest.update({
      where: { id: request.id },
      data: {
        status: 'REJECTED',
        reviewedById: req.user.id,
        reviewedAt: new Date(),
        rejectReason: req.body.reason,
      },
    });

    // A self-signup account that is rejected must not linger as a login.
    if (request.userId) {
      const linked = await rawPrisma.user.findUnique({ where: { id: request.userId } });
      if (linked?.status === 'PENDING') {
        await rawPrisma.user.update({ where: { id: linked.id }, data: { status: 'ARCHIVED' } });
        await notify({
          userId: linked.id,
          branchId: request.branchId,
          type: 'JOIN_REJECTED',
          titleEn: 'Application not accepted',
          titleAr: 'لم يتم قبول الطلب',
          bodyEn: req.body.reason ?? `Your application to ${request.branch.name} was not accepted.`,
          bodyAr: req.body.reason ?? `لم يتم قبول طلبك للانضمام لفرع ${request.branch.nameAr}.`,
        });
      }
    }

    await recordAudit({
      req,
      action: 'join_request.reject',
      entityType: 'JoinRequest',
      entityId: request.id,
      branchId: request.branchId,
      before: { status: 'PENDING', applicant: request.email },
      after: { status: 'REJECTED', reason: req.body.reason },
    });

    res.json({ success: true, request: updated });
  }),
);

// ------------------------------- POST /  (manager files a request manually)
const manualSchema = z.object({
  fullName: z.string().min(3).max(120),
  email: z.string().email(),
  phone: z.string().max(30).optional(),
  yearsExp: z.coerce.number().int().min(0).max(60).optional(),
  message: z.string().max(500).optional(),
  branchId: z.string().uuid().optional(),
});

router.post(
  '/',
  requirePermission(P.JOIN_REVIEW),
  validate(manualSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a branch you manage');
    }

    const request = await prisma.joinRequest.create({
      data: { ...req.body, branchId, email: req.body.email.toLowerCase(), status: 'PENDING' },
    });

    await recordAudit({
      req,
      action: 'join_request.create',
      entityType: 'JoinRequest',
      entityId: request.id,
      branchId,
      after: request,
    });

    res.status(201).json({ request });
  }),
);

export default router;
