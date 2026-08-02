import { rawPrisma } from '../db/prisma.js';
import { num, round2 } from '../utils/helpers.js';

/**
 * Resolve the commission percentage that applies to a barber for a given
 * service at a given moment.
 *
 * Precedence:  service-specific active rule  >  barber-wide active rule
 *              >  BarberProfile.defaultCommission  >  0
 */
export async function resolveCommissionPercent({ branchId, barberId, serviceId, at = new Date() }) {
  const rules = await rawPrisma.commissionRule.findMany({
    where: {
      branchId,
      barberId,
      effectiveFrom: { lte: at },
      AND: [
        // Rule is still open, or was open at `at`
        { OR: [{ effectiveTo: null }, { effectiveTo: { gte: at } }] },
        // Either the service-specific rule, or the barber-wide one
        { OR: [{ serviceId: serviceId ?? null }, { serviceId: null }] },
      ],
    },
    orderBy: [{ effectiveFrom: 'desc' }],
  });

  const serviceRule = rules.find((r) => r.serviceId === serviceId);
  if (serviceRule) return num(serviceRule.percent);

  const globalRule = rules.find((r) => r.serviceId === null);
  if (globalRule) return num(globalRule.percent);

  const profile = await rawPrisma.barberProfile.findUnique({
    where: { userId: barberId },
    select: { defaultCommission: true },
  });
  return profile ? num(profile.defaultCommission) : 0;
}

/** Build priced invoice lines with a frozen commission snapshot on each. */
export async function buildInvoiceLines({ branchId, barberId, items, at = new Date() }) {
  const lines = [];
  let subtotal = 0;
  let commissionTotal = 0;

  for (const item of items) {
    const lineBarberId = item.barberId || barberId;
    const quantity = Number(item.quantity ?? 1);

    let name = item.name;
    let nameAr = item.nameAr;
    let unitPrice = Number(item.unitPrice ?? 0);

    if (item.serviceId) {
      const service = await rawPrisma.service.findFirst({
        where: { id: item.serviceId, branchId },
        select: { name: true, nameAr: true, price: true },
      });
      if (!service) {
        throw Object.assign(new Error('Service does not belong to this branch'), { status: 400 });
      }
      name = name ?? service.name;
      nameAr = nameAr ?? service.nameAr;
      if (item.unitPrice === undefined || item.unitPrice === null) unitPrice = num(service.price);
    }

    const lineTotal = round2(unitPrice * quantity);
    const percent = await resolveCommissionPercent({
      branchId,
      barberId: lineBarberId,
      serviceId: item.serviceId ?? null,
      at,
    });
    const commissionAmount = round2((lineTotal * percent) / 100);

    subtotal = round2(subtotal + lineTotal);
    commissionTotal = round2(commissionTotal + commissionAmount);

    lines.push({
      serviceId: item.serviceId ?? null,
      barberId: lineBarberId,
      name: name ?? 'Service',
      nameAr: nameAr ?? name ?? 'خدمة',
      unitPrice,
      quantity,
      lineTotal,
      commissionPercent: percent,
      commissionAmount,
    });
  }

  return { lines, subtotal, commissionTotal };
}

/**
 * Close the currently active rule and open a new one. Nothing is ever deleted,
 * so `commission_rules` doubles as the historical record required by the spec.
 */
export async function changeCommission({ branchId, barberId, serviceId = null, percent, createdById, note }) {
  const now = new Date();

  const current = await rawPrisma.commissionRule.findFirst({
    where: { branchId, barberId, serviceId, effectiveTo: null },
    orderBy: { effectiveFrom: 'desc' },
  });

  const previousPercent = current ? num(current.percent) : null;

  await rawPrisma.$transaction(async (tx) => {
    if (current) {
      await tx.commissionRule.update({
        where: { id: current.id },
        data: { effectiveTo: now },
      });
    }
    await tx.commissionRule.create({
      data: {
        branchId,
        barberId,
        serviceId,
        percent,
        effectiveFrom: now,
        createdById,
        note,
      },
    });
    // Keep the profile fallback in sync with the barber-wide rate.
    if (serviceId === null) {
      await tx.barberProfile.updateMany({
        where: { userId: barberId, branchId },
        data: { defaultCommission: percent },
      });
    }
  });

  return { previousPercent, newPercent: percent };
}
