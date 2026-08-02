import { rawPrisma } from '../db/prisma.js';

/**
 * Append-only audit trail. Written with the raw client so a log entry can never
 * be dropped by tenant filtering — the branchId is supplied explicitly.
 */
export async function recordAudit({
  req,
  action,
  entityType,
  entityId = null,
  branchId = null,
  before = null,
  after = null,
}) {
  try {
    await rawPrisma.auditLog.create({
      data: {
        branchId: branchId ?? req?.branchScope?.activeBranchId ?? null,
        actorId: req?.user?.id ?? null,
        actorName: req?.user?.fullName ?? 'system',
        action,
        entityType,
        entityId: entityId ? String(entityId) : null,
        before: before ? JSON.parse(JSON.stringify(before)) : undefined,
        after: after ? JSON.parse(JSON.stringify(after)) : undefined,
        ip: req?.ip ?? null,
        userAgent: req?.headers?.['user-agent']?.slice(0, 255) ?? null,
      },
    });
  } catch (err) {
    // Auditing must never break the business operation it is describing.
    console.error('[audit] failed to record entry:', err.message);
  }
}
