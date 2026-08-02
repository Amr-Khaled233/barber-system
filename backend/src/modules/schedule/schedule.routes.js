import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireAnyPermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, badRequest, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { dayjs, dateOnly } from '../../utils/helpers.js';

const router = Router();

// ============================================================ SHIFTS

const shiftSchema = z.object({
  userId: z.string().uuid(),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  branchId: z.string().uuid().optional(),
});

router.get(
  '/shifts',
  requireAnyPermission(P.SHIFT_VIEW, P.SHIFT_MANAGE),
  asyncHandler(async (req, res) => {
    const canSeeAll = req.user.permissions.includes(P.SHIFT_MANAGE);
    const userId = req.query.userId ? String(req.query.userId) : null;

    const where = {
      isActive: true,
      ...(canSeeAll ? (userId ? { userId } : {}) : { userId: req.user.id }),
    };

    const shifts = await prisma.shift.findMany({
      where,
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      include: { user: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true, role: true } } },
    });

    res.json({ shifts });
  }),
);

router.post(
  '/shifts',
  requirePermission(P.SHIFT_MANAGE),
  validate(shiftSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a branch you manage');
    }
    if (req.body.startTime >= req.body.endTime) {
      throw badRequest('Shift end time must be after the start time');
    }

    const member = await rawPrisma.user.findFirst({
      where: {
        id: req.body.userId,
        OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }],
      },
    });
    if (!member) throw badRequest('Employee is not part of this branch');

    const shift = await prisma.shift.create({ data: { ...req.body, branchId } });
    await recordAudit({
      req, action: 'shift.create', entityType: 'Shift', entityId: shift.id, branchId, after: shift,
    });

    res.status(201).json({ shift });
  }),
);

router.delete(
  '/shifts/:id',
  requirePermission(P.SHIFT_MANAGE),
  asyncHandler(async (req, res) => {
    const before = await prisma.shift.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Shift not found in your branch');

    await prisma.shift.delete({ where: { id: before.id } });
    await recordAudit({
      req, action: 'shift.delete', entityType: 'Shift', entityId: before.id,
      branchId: before.branchId, before,
    });

    res.json({ success: true });
  }),
);

// ======================================================== ATTENDANCE

router.get(
  '/attendance',
  requireAnyPermission(P.ATTENDANCE_VIEW, P.ATTENDANCE_SELF),
  asyncHandler(async (req, res) => {
    const canSeeAll = req.user.permissions.includes(P.ATTENDANCE_VIEW);
    const { from, to, userId } = req.query;

    const where = {
      ...(canSeeAll ? (userId ? { userId: String(userId) } : {}) : { userId: req.user.id }),
      ...(from || to
        ? {
            workDate: {
              ...(from ? { gte: dateOnly(String(from)) } : {}),
              ...(to ? { lte: dateOnly(String(to)) } : {}),
            },
          }
        : { workDate: { gte: dateOnly(dayjs().subtract(30, 'day')) } }),
    };

    const records = await prisma.attendance.findMany({
      where,
      orderBy: [{ workDate: 'desc' }],
      include: { user: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true } } },
    });

    res.json({ attendance: records });
  }),
);

/** Barber checks themselves in; lateness is derived from their shift. */
router.post(
  '/attendance/check-in',
  requirePermission(P.ATTENDANCE_SELF),
  asyncHandler(async (req, res) => {
    const branchId = req.user.primaryBranchId ?? req.branchScope.activeBranchId;
    if (!branchId) throw badRequest('No branch assigned to your account');

    const now = dayjs();
    const workDate = dateOnly(now);

    const existing = await prisma.attendance.findFirst({
      where: { userId: req.user.id, workDate },
    });
    if (existing?.checkIn) throw badRequest('You have already checked in today');

    const shift = await prisma.shift.findFirst({
      where: { userId: req.user.id, dayOfWeek: now.day(), isActive: true },
      orderBy: { startTime: 'asc' },
    });

    let minutesLate = 0;
    let status = 'PRESENT';
    if (shift) {
      const [h, m] = shift.startTime.split(':').map(Number);
      const expected = now.hour(h).minute(m).second(0);
      minutesLate = Math.max(0, now.diff(expected, 'minute'));
      if (minutesLate > 10) status = 'LATE';
    }

    const record = existing
      ? await prisma.attendance.update({
          where: { id: existing.id },
          data: { checkIn: now.toDate(), status, minutesLate },
        })
      : await prisma.attendance.create({
          data: { branchId, userId: req.user.id, workDate, checkIn: now.toDate(), status, minutesLate },
        });

    await recordAudit({
      req, action: 'attendance.check_in', entityType: 'Attendance', entityId: record.id,
      branchId, after: { status, minutesLate },
    });

    res.json({ attendance: record });
  }),
);

router.post(
  '/attendance/check-out',
  requirePermission(P.ATTENDANCE_SELF),
  asyncHandler(async (req, res) => {
    const workDate = dateOnly();
    const existing = await prisma.attendance.findFirst({
      where: { userId: req.user.id, workDate },
    });
    if (!existing?.checkIn) throw badRequest('You have not checked in today');
    if (existing.checkOut) throw badRequest('You have already checked out today');

    const record = await prisma.attendance.update({
      where: { id: existing.id },
      data: { checkOut: new Date() },
    });

    res.json({ attendance: record });
  }),
);

/** Manager records or corrects an entry (e.g. marking an absence). */
const manualAttendanceSchema = z.object({
  userId: z.string().uuid(),
  workDate: z.coerce.date(),
  status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'ON_LEAVE']),
  checkIn: z.coerce.date().optional(),
  checkOut: z.coerce.date().optional(),
  note: z.string().max(255).optional(),
});

router.post(
  '/attendance',
  requirePermission(P.ATTENDANCE_MANAGE),
  validate(manualAttendanceSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.branchScope.activeBranchId;
    if (!branchId) throw forbidden('Select a specific branch first');

    const { userId, workDate, ...rest } = req.body;
    const day = dateOnly(workDate);

    const member = await rawPrisma.user.findFirst({
      where: { id: userId, OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }] },
    });
    if (!member) throw badRequest('Employee is not part of this branch');

    const existing = await prisma.attendance.findFirst({ where: { userId, workDate: day } });
    const record = existing
      ? await prisma.attendance.update({ where: { id: existing.id }, data: rest })
      : await prisma.attendance.create({ data: { branchId, userId, workDate: day, ...rest } });

    await recordAudit({
      req, action: 'attendance.manual_entry', entityType: 'Attendance', entityId: record.id,
      branchId, before: existing, after: record,
    });

    res.json({ attendance: record });
  }),
);

/** Today's status for the signed-in employee — drives the dashboard widget. */
router.get(
  '/attendance/me/today',
  requirePermission(P.ATTENDANCE_SELF),
  asyncHandler(async (req, res) => {
    const record = await prisma.attendance.findFirst({
      where: { userId: req.user.id, workDate: dateOnly() },
    });
    res.json({ attendance: record ?? null });
  }),
);

export default router;
