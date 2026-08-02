import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, badRequest, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { notify } from '../../services/notification.service.js';
import { num, dayjs, parsePagination, paginated } from '../../utils/helpers.js';

const router = Router();

const createSchema = z.object({
  customerId: z.string().uuid().optional(),
  customer: z
    .object({
      fullName: z.string().min(2).max(120),
      phone: z.string().min(6).max(30),
      email: z.string().email().optional().or(z.literal('')),
    })
    .optional(),
  barberId: z.string().uuid(),
  startAt: z.coerce.date(),
  serviceIds: z.array(z.string().uuid()).min(1),
  notes: z.string().max(500).optional(),
  branchId: z.string().uuid().optional(),
});

/**
 * Barbers may only ever see their own diary. This is enforced server-side in
 * addition to the branch scope.
 */
function ownershipFilter(req) {
  const canSeeAll = req.user.permissions.includes(P.APPOINTMENT_VIEW);
  return canSeeAll ? {} : { barberId: req.user.id };
}

const shape = (a) => ({
  ...a,
  services: a.services?.map((s) => ({
    id: s.serviceId,
    name: s.service?.name,
    nameAr: s.service?.nameAr,
    price: num(s.price),
    durationMin: s.durationMin,
  })),
  total: a.services?.reduce((sum, s) => sum + num(s.price), 0) ?? 0,
});

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requireAnyPermission(P.APPOINTMENT_VIEW, P.APPOINTMENT_VIEW_OWN),
  asyncHandler(async (req, res) => {
    const { from, to, status, barberId } = req.query;
    const { page, pageSize, skip, take } = parsePagination(req.query, 50);

    const where = {
      ...ownershipFilter(req),
      ...(status ? { status: String(status) } : {}),
      ...(barberId && req.user.permissions.includes(P.APPOINTMENT_VIEW)
        ? { barberId: String(barberId) }
        : {}),
      ...(from || to
        ? {
            startAt: {
              ...(from ? { gte: dayjs(String(from)).startOf('day').toDate() } : {}),
              ...(to ? { lte: dayjs(String(to)).endOf('day').toDate() } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.appointment.findMany({
        where, skip, take,
        orderBy: { startAt: 'asc' },
        include: {
          customer: { select: { id: true, fullName: true, phone: true } },
          barber: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true } },
          branch: { select: { id: true, name: true, nameAr: true, currency: true } },
          services: { include: { service: { select: { name: true, nameAr: true, color: true } } } },
          invoice: { select: { id: true, invoiceNumber: true, total: true } },
        },
      }),
      prisma.appointment.count({ where }),
    ]);

    res.json(paginated(items.map(shape), total, { page, pageSize }));
  }),
);

// ------------------------------------------------------- GET /agenda/today
router.get(
  '/agenda/today',
  requireAnyPermission(P.APPOINTMENT_VIEW, P.APPOINTMENT_VIEW_OWN),
  asyncHandler(async (req, res) => {
    const day = req.query.date ? dayjs(String(req.query.date)) : dayjs();

    const items = await prisma.appointment.findMany({
      where: {
        ...ownershipFilter(req),
        startAt: { gte: day.startOf('day').toDate(), lte: day.endOf('day').toDate() },
      },
      orderBy: { startAt: 'asc' },
      include: {
        customer: { select: { id: true, fullName: true, phone: true } },
        barber: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true } },
        services: { include: { service: { select: { name: true, nameAr: true, color: true } } } },
      },
    });

    res.json({ date: day.format('YYYY-MM-DD'), appointments: items.map(shape) });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.APPOINTMENT_MANAGE),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a branch you manage');
    }

    const { barberId, startAt, serviceIds, notes } = req.body;

    // Every referenced entity must belong to this branch.
    const barber = await rawPrisma.user.findFirst({
      where: {
        id: barberId,
        status: 'ACTIVE',
        OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }],
      },
      select: { id: true, fullName: true },
    });
    if (!barber) throw badRequest('Barber is not part of this branch');

    const services = await rawPrisma.service.findMany({
      where: { id: { in: serviceIds }, branchId, isActive: true },
    });
    if (services.length !== serviceIds.length) {
      throw badRequest('One or more services do not belong to this branch');
    }

    // Resolve or create the customer.
    let customerId = req.body.customerId;
    if (!customerId) {
      if (!req.body.customer) throw badRequest('Provide customerId or customer details');
      const { fullName, phone, email } = req.body.customer;
      const existing = await rawPrisma.customer.findFirst({ where: { branchId, phone } });
      customerId = existing
        ? existing.id
        : (await rawPrisma.customer.create({
            data: { branchId, fullName, phone, email: email || null },
          })).id;
    } else {
      const exists = await rawPrisma.customer.findFirst({ where: { id: customerId, branchId } });
      if (!exists) throw badRequest('Customer does not belong to this branch');
    }

    const totalMinutes = services.reduce((sum, s) => sum + s.durationMin, 0);
    const start = dayjs(startAt);
    const end = start.add(totalMinutes, 'minute');

    // Double-booking guard: overlap on the same barber.
    const clash = await rawPrisma.appointment.findFirst({
      where: {
        branchId,
        barberId,
        status: { in: ['PENDING', 'CONFIRMED', 'IN_PROGRESS'] },
        startAt: { lt: end.toDate() },
        endAt: { gt: start.toDate() },
      },
    });
    if (clash) throw badRequest('This barber already has a booking in that time slot');

    const appointment = await rawPrisma.appointment.create({
      data: {
        branchId,
        customerId,
        barberId,
        startAt: start.toDate(),
        endAt: end.toDate(),
        notes,
        status: 'CONFIRMED',
        createdById: req.user.id,
        services: {
          create: services.map((s) => ({
            serviceId: s.id,
            price: s.price,
            durationMin: s.durationMin,
          })),
        },
      },
      include: {
        customer: { select: { id: true, fullName: true, phone: true } },
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        services: { include: { service: { select: { name: true, nameAr: true } } } },
      },
    });

    await rawPrisma.customer.update({ where: { id: customerId }, data: { visits: { increment: 1 } } });

    await recordAudit({
      req, action: 'appointment.create', entityType: 'Appointment', entityId: appointment.id,
      branchId, after: { barberId, startAt: appointment.startAt, serviceIds },
    });

    await notify({
      userId: barberId,
      branchId,
      type: 'NEW_APPOINTMENT',
      titleEn: 'New appointment',
      titleAr: 'حجز جديد',
      bodyEn: `${appointment.customer.fullName} at ${start.format('DD MMM, HH:mm')}`,
      bodyAr: `${appointment.customer.fullName} في ${start.format('DD MMM, HH:mm')}`,
      link: '/appointments',
    });

    res.status(201).json({ appointment: shape(appointment) });
  }),
);

// ------------------------------------------------------ PATCH /:id/status
const statusSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
  reason: z.string().max(255).optional(),
});

router.patch(
  '/:id/status',
  requireAnyPermission(P.APPOINTMENT_MANAGE, P.APPOINTMENT_VIEW_OWN),
  validate(statusSchema),
  asyncHandler(async (req, res) => {
    const before = await prisma.appointment.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Appointment not found in your branch');

    const canManage = req.user.permissions.includes(P.APPOINTMENT_MANAGE);
    const isOwnBooking = before.barberId === req.user.id;
    if (!canManage && !isOwnBooking) throw forbidden('This is not your appointment');
    // A barber may progress their own work but not cancel a booking outright.
    if (!canManage && !['IN_PROGRESS', 'COMPLETED'].includes(req.body.status)) {
      throw forbidden('You can only mark your appointments as in-progress or completed');
    }

    const appointment = await prisma.appointment.update({
      where: { id: before.id },
      data: { status: req.body.status },
      include: {
        customer: { select: { id: true, fullName: true, phone: true } },
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        services: { include: { service: { select: { name: true, nameAr: true } } } },
      },
    });

    await recordAudit({
      req, action: `appointment.${req.body.status.toLowerCase()}`, entityType: 'Appointment',
      entityId: before.id, branchId: before.branchId,
      before: { status: before.status }, after: { status: appointment.status, reason: req.body.reason },
    });

    res.json({ appointment: shape(appointment) });
  }),
);

// ------------------------------------------------------------- PATCH /:id
router.patch(
  '/:id',
  requirePermission(P.APPOINTMENT_MANAGE),
  validate(z.object({ startAt: z.coerce.date().optional(), notes: z.string().max(500).optional(), barberId: z.string().uuid().optional() })),
  asyncHandler(async (req, res) => {
    const before = await prisma.appointment.findFirst({
      where: { id: req.params.id },
      include: { services: true },
    });
    if (!before) throw notFound('Appointment not found in your branch');

    const data = { ...req.body };
    if (req.body.startAt) {
      const minutes = before.services.reduce((sum, s) => sum + s.durationMin, 0);
      data.endAt = dayjs(req.body.startAt).add(minutes, 'minute').toDate();
    }

    const appointment = await prisma.appointment.update({
      where: { id: before.id },
      data,
      include: {
        customer: { select: { id: true, fullName: true, phone: true } },
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        services: { include: { service: { select: { name: true, nameAr: true } } } },
      },
    });

    await recordAudit({
      req, action: 'appointment.update', entityType: 'Appointment', entityId: before.id,
      branchId: before.branchId, before: { startAt: before.startAt, barberId: before.barberId }, after: data,
    });

    res.json({ appointment: shape(appointment) });
  }),
);

export default router;
