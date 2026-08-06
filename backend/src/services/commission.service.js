import { rawPrisma } from '../db/prisma.js';
import { num, round2 } from '../utils/helpers.js';

/**
 * Build priced invoice lines, freezing the barber's commission rate onto each
 * line at the moment of sale. A later rate change can therefore never rewrite
 * what someone already earned.
 */
export async function buildInvoiceLines({ branchId, barberId, items, chargedTotal }) {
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

  // No adjustment: what was charged is the list price.
  if (chargedTotal === undefined || chargedTotal === null || chargedTotal === subtotal) {
    return { lines, subtotal, total: subtotal, commissionTotal };
  }

  /**
   * The cashier changed the amount actually charged. Spread the difference
   * across the lines in proportion to their price, so:
   *
   *   • the line totals still add up to exactly what was collected — reports
   *     built on lines and reports built on invoice totals cannot disagree;
   *   • commission is earned on money that actually came in, so a discount is
   *     shared between the barber and the shop rather than falling entirely
   *     on one of them.
   *
   * `unitPrice` keeps the list price, so the invoice still records what the
   * service costs and what was given away.
   */
  const total = round2(chargedTotal);
  const ratio = subtotal > 0 ? total / subtotal : 0;

  let allocated = 0;
  let adjustedCommission = 0;

  lines.forEach((line, index) => {
    const isLast = index === lines.length - 1;
    // The last line absorbs the rounding remainder, so the parts always sum
    // back to the total exactly.
    const share = isLast ? round2(total - allocated) : round2(line.lineTotal * ratio);
    allocated = round2(allocated + share);

    line.lineTotal = share;
    line.commissionAmount = round2((share * line.commissionPercent) / 100);
    adjustedCommission = round2(adjustedCommission + line.commissionAmount);
  });

  return { lines, subtotal, total, commissionTotal: adjustedCommission };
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
