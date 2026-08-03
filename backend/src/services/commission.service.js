import { rawPrisma } from '../db/prisma.js';
import { num, round2 } from '../utils/helpers.js';

/**
 * Build priced invoice lines, freezing the barber's commission rate onto each
 * line at the moment of sale. A later rate change can therefore never rewrite
 * what someone already earned.
 */
export async function buildInvoiceLines({ branchId, barberId, items }) {
  const barber = await rawPrisma.barber.findFirst({
    where: { id: barberId, branchId },
    select: { id: true, commissionPercent: true, isActive: true },
  });
  if (!barber) {
    throw Object.assign(new Error('Barber does not belong to this branch'), { status: 400 });
  }

  const percent = num(barber.commissionPercent);
  const lines = [];
  let subtotal = 0;
  let commissionTotal = 0;

  for (const item of items) {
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

    if (!name) {
      throw Object.assign(new Error('Every invoice line needs a service or a name'), { status: 400 });
    }

    const lineTotal = round2(unitPrice * quantity);
    const commissionAmount = round2((lineTotal * percent) / 100);

    subtotal = round2(subtotal + lineTotal);
    commissionTotal = round2(commissionTotal + commissionAmount);

    lines.push({
      serviceId: item.serviceId ?? null,
      barberId,
      name,
      nameAr: nameAr ?? name,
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
 * Change a barber's rate. The previous entry is closed rather than replaced,
 * so `barber_rate_history` stays a complete record of what was paid when —
 * which is what makes the frozen line snapshots explainable after the fact.
 */
export async function changeBarberRate({ barberId, percent, changedByName, note }) {
  const now = new Date();

  const current = await rawPrisma.barberRateHistory.findFirst({
    where: { barberId, effectiveTo: null },
    orderBy: { effectiveFrom: 'desc' },
  });

  const previousPercent = current ? num(current.percent) : null;
  if (previousPercent === percent) return { previousPercent, newPercent: percent, changed: false };

  await rawPrisma.$transaction(async (tx) => {
    if (current) {
      await tx.barberRateHistory.update({
        where: { id: current.id },
        data: { effectiveTo: now },
      });
    }
    await tx.barberRateHistory.create({
      data: { barberId, percent, effectiveFrom: now, changedByName, note },
    });
    await tx.barber.update({ where: { id: barberId }, data: { commissionPercent: percent } });
  });

  return { previousPercent, newPercent: percent, changed: true };
}
