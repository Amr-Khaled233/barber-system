import { rawPrisma } from '../db/prisma.js';

/**
 * Notifications are stored bilingually so each recipient reads them in their
 * own language preference without any runtime translation step.
 */
export async function notify({ userId, branchId = null, type = 'SYSTEM', titleEn, titleAr, bodyEn, bodyAr, link }) {
  if (!userId) return null;
  try {
    return await rawPrisma.notification.create({
      data: { userId, branchId, type, titleEn, titleAr, bodyEn, bodyAr, link },
    });
  } catch (err) {
    console.error('[notify] failed:', err.message);
    return null;
  }
}

export async function notifyMany(userIds, payload) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return;
  try {
    await rawPrisma.notification.createMany({
      data: unique.map((userId) => ({ userId, ...payload })),
    });
  } catch (err) {
    console.error('[notify] bulk failed:', err.message);
  }
}

/** Everyone who should hear about branch-level events. */
export async function branchManagerIds(branchId) {
  const rows = await rawPrisma.user.findMany({
    where: {
      status: 'ACTIVE',
      role: { in: ['BRANCH_MANAGER', 'DEPUTY_MANAGER'] },
      OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
