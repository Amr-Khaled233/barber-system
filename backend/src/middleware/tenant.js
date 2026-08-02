import { rawPrisma } from '../db/prisma.js';
import { runWithTenant } from '../db/context.js';
import { forbidden, badRequest } from '../utils/errors.js';

/**
 * Establishes the branch scope for the request and runs the rest of the chain
 * inside it. Everything downstream — including every Prisma call — is confined
 * to `req.branchScope`.
 *
 * Scope resolution:
 *   • SUPER_ADMIN with `X-Branch-Id` / `?branchId=` -> that single branch
 *   • SUPER_ADMIN without a selection            -> all active branches
 *   • Everyone else with a selection             -> only if it's in their list
 *   • Everyone else without a selection          -> all branches they belong to
 */
export async function resolveTenant(req, res, next) {
  try {
    const user = req.user;
    if (!user) return next(forbidden('Not authenticated'));

    const requested =
      req.headers['x-branch-id'] || req.query.branchId || req.body?.branchId || null;

    let branchIds;
    let activeBranchId = null;

    if (user.isSuperAdmin) {
      if (requested && requested !== 'all') {
        const exists = await rawPrisma.branch.findUnique({
          where: { id: String(requested) },
          select: { id: true },
        });
        if (!exists) return next(badRequest('Selected branch does not exist'));
        branchIds = [exists.id];
        activeBranchId = exists.id;
      } else {
        const all = await rawPrisma.branch.findMany({ select: { id: true } });
        branchIds = all.map((b) => b.id);
      }
    } else {
      const allowed = user.allowedBranchIds ?? [];
      if (allowed.length === 0) {
        return next(forbidden('Your account is not linked to any branch'));
      }
      if (requested && requested !== 'all') {
        if (!allowed.includes(String(requested))) {
          return next(forbidden('You do not have access to this branch'));
        }
        branchIds = [String(requested)];
        activeBranchId = String(requested);
      } else {
        branchIds = allowed;
        activeBranchId = allowed.length === 1 ? allowed[0] : user.primaryBranchId ?? allowed[0];
      }
    }

    req.branchScope = {
      branchIds,
      activeBranchId,
      isAllBranches: user.isSuperAdmin && !activeBranchId,
    };

    // Everything from here on is branch-filtered at the database layer.
    runWithTenant(
      { branchIds, userId: user.id, role: user.role, bypass: false },
      () => next(),
    );
  } catch (err) {
    next(err);
  }
}

/**
 * For endpoints that legitimately need cross-branch reads (super-admin branch
 * comparison). Only reachable by SUPER_ADMIN.
 */
export function requireGlobalScope(req, _res, next) {
  if (!req.user?.isSuperAdmin) return next(forbidden('Owner access required'));
  next();
}
