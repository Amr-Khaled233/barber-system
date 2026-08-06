import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { dayjs, dateOnly } from '../../utils/helpers.js';

const router = Router();

/**
 * Attendance is written by hand: the owner opens the day and types who came in
 * and when. There is no clock-in device and barbers have no accounts, so this
 * is a record the owner keeps rather than something the system observes.
 */

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

/**
 * How late someone was, in minutes.
 *
 * An explicit figure always wins — the owner may know the shift started
 * earlier, or that the delay was agreed. Otherwise measure the check-in
 * against the branch's opening time. Arriving before opening is not late, so
 * the floor is zero.
 */
function resolveMinutesLate(entry, barber) {
  if (entry.minutesLate !== undefined && entry.minutesLate !== null) return entry.minutesLate;
  if (!entry.checkIn || !barber.branch?.openingTime) return null;
  return Math.max(0, toMinutes(entry.checkIn) - toMinutes(barber.branch.openingTime));
}

const entrySchema = z.object({
  barberId: z.string().uuid(),
  workDate: z.coerce.date(),
  status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'OFF']).default('PRESENT'),
  checkIn: z.string().regex(HHMM).nullable().optional(),
  checkOut: z.string().regex(HHMM).nullable().optional(),
  /// Minutes late. Omit it and the server works it out from the check-in
  /// against the branch's opening time.
  minutesLate: z.coerce.number().int().min(0).max(1440).nullable().optional(),
  note: z.string().max(255).optional(),
});

// ------------------------------------------------- GET /  (one day's sheet)
/**
 * Returns every active barber for the branch with that day's record attached,
 * so the screen can show the whole roster whether or not anyone has been
 * marked yet.
 */
router.get(
  '/',
  requirePermission(P.ATTENDANCE_VIEW),
  asyncHandler(async (req, res) => {
    const day = dateOnly(req.query.date ? String(req.query.date) : undefined);

    const [barbers, records] = await Promise.all([
      prisma.barber.findMany({
        where: { isActive: true },
        orderBy: { fullName: 'asc' },
        include: { branch: { select: { id: true, name: true, nameAr: true, openingTime: true } } },
      }),
      prisma.attendance.findMany({ where: { workDate: day } }),
    ]);

    const byBarber = new Map(records.map((r) => [r.barberId, r]));

    res.json({
      date: dayjs(day).format('YYYY-MM-DD'),
      roster: barbers.map((barber) => {
        const record = byBarber.get(barber.id);
        return {
          barberId: barber.id,
          fullName: barber.fullName,
          fullNameAr: barber.fullNameAr,
          phone: barber.phone,
          branch: barber.branch,
          opensAt: barber.branch?.openingTime ?? null,
          // null until someone records the day
          status: record?.status ?? null,
          checkIn: record?.checkIn ?? null,
          checkOut: record?.checkOut ?? null,
          minutesLate: record?.minutesLate ?? null,
          note: record?.note ?? null,
          recordedBy: record?.recordedBy ?? null,
        };
      }),
    });
  }),
);

// ------------------------------------------- GET /summary  (a date range)
router.get(
  '/summary',
  requirePermission(P.ATTENDANCE_VIEW),
  asyncHandler(async (req, res) => {
    const from = dateOnly(req.query.from ? String(req.query.from) : dayjs().startOf('month'));
    const to = dateOnly(req.query.to ? String(req.query.to) : undefined);

    const [barbers, records] = await Promise.all([
      prisma.barber.findMany({
        where: { isActive: true },
        orderBy: { fullName: 'asc' },
        select: { id: true, fullName: true, fullNameAr: true },
      }),
      prisma.attendance.findMany({ where: { workDate: { gte: from, lte: to } } }),
    ]);

    const rows = barbers.map((barber) => {
      const own = records.filter((r) => r.barberId === barber.id);
      const count = (status) => own.filter((r) => r.status === status).length;
      const present = count('PRESENT');
      const late = count('LATE');
      const marked = own.length;

      const lateMinutes = own.reduce((sum, r) => sum + (r.minutesLate ?? 0), 0);

      return {
        barberId: barber.id,
        fullName: barber.fullName,
        fullNameAr: barber.fullNameAr,
        daysRecorded: marked,
        totalLateMinutes: lateMinutes,
        averageLateMinutes: late ? Math.round(lateMinutes / late) : 0,
        present,
        late,
        absent: count('ABSENT'),
        off: count('OFF'),
        // Out of the days actually recorded, not the calendar — an unmarked
        // day is unknown, not an absence.
        attendanceRate: marked ? Math.round(((present + late) / marked) * 1000) / 10 : 0,
      };
    });

    res.json({
      range: { from: dayjs(from).format('YYYY-MM-DD'), to: dayjs(to).format('YYYY-MM-DD') },
      barbers: rows,
    });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.ATTENDANCE_MANAGE),
  validate(entrySchema),
  asyncHandler(async (req, res) => {
    const { barberId, workDate, ...rest } = req.body;
    const day = dateOnly(workDate);

    const barber = await prisma.barber.findFirst({
      where: { id: barberId },
      include: { branch: { select: { openingTime: true } } },
    });
    if (!barber) throw notFound('Barber not found in your branch');

    const existing = await prisma.attendance.findFirst({
      where: { barberId, workDate: day },
    });

    // Someone who is off or absent has no hours; clear them rather than
    // leaving a stale time on the row.
    const times =
      rest.status === 'ABSENT' || rest.status === 'OFF'
        ? { checkIn: null, checkOut: null }
        : { checkIn: rest.checkIn ?? null, checkOut: rest.checkOut ?? null };

    const data = {
      status: rest.status,
      note: rest.note ?? null,
      ...times,
      minutesLate: rest.status === 'LATE' ? resolveMinutesLate(rest, barber) : null,
      recordedBy: req.user.fullName,
    };

    const record = existing
      ? await prisma.attendance.update({ where: { id: existing.id }, data })
      : await rawPrisma.attendance.create({
          data: { ...data, barberId, workDate: day, branchId: barber.branchId },
        });

    await recordAudit({
      req,
      action: existing ? 'attendance.update' : 'attendance.record',
      entityType: 'Attendance',
      entityId: record.id,
      branchId: barber.branchId,
      before: existing ? { status: existing.status, checkIn: existing.checkIn } : null,
      after: {
        status: record.status,
        checkIn: record.checkIn,
        checkOut: record.checkOut,
        minutesLate: record.minutesLate,
      },
    });

    res.json({ record });
  }),
);

// ------------------------------------------------------------ DELETE /:id
router.delete(
  '/:id',
  requirePermission(P.ATTENDANCE_MANAGE),
  asyncHandler(async (req, res) => {
    const before = await prisma.attendance.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Record not found in your branch');

    await prisma.attendance.delete({ where: { id: before.id } });
    await recordAudit({
      req,
      action: 'attendance.delete',
      entityType: 'Attendance',
      entityId: before.id,
      branchId: before.branchId,
      before,
    });

    res.json({ success: true });
  }),
);

export default router;
