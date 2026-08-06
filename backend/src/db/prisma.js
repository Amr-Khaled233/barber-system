import { PrismaClient } from '@prisma/client';
import { getTenantContext } from './context.js';
import { env } from '../config/env.js';

/**
 * Models that carry a `branchId` column and must therefore be filtered by the
 * caller's branch scope on EVERY operation.
 */
const BRANCH_SCOPED_MODELS = new Set([
  'Barber',
  'ServiceCategory',
  'Service',
  'Invoice',
  'Attendance',
  'Expense',
  'AuditLog',
]);

/** Operations whose `where` clause we rewrite. */
const WHERE_OPS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'findUnique',
  'findUniqueOrThrow',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
  'groupBy',
]);

/** Operations that write new rows and therefore need `branchId` stamped in. */
const CREATE_OPS = new Set(['create', 'createMany', 'upsert']);

function branchFilter(branchIds) {
  return branchIds.length === 1 ? branchIds[0] : { in: branchIds };
}

/**
 * Merge the tenant restriction into an existing `where` without letting the
 * caller widen it.
 *
 * The restriction is merged at the top level rather than nested under `AND`.
 * Top-level keys are ANDed by Prisma either way, so the guarantee is the same
 * — but `update` and `delete` require a unique field (`id`, or a compound
 * unique) to sit at the top level of `where`, and an `AND` wrapper hides it,
 * failing the call outright.
 *
 * The one case that still has to nest: a caller who already constrained
 * `branchId`. Overwriting theirs could *widen* the query, so those are ANDed
 * and the narrower of the two wins.
 */
function scopeWhere(where, branchIds) {
  const restriction = { branchId: branchFilter(branchIds) };
  if (!where || Object.keys(where).length === 0) return restriction;
  if (where.branchId !== undefined) return { AND: [where, restriction] };
  return { ...where, ...restriction };
}

function stampBranch(data, branchIds) {
  // Only safe to auto-stamp when the scope is a single, unambiguous branch.
  if (!data || branchIds.length !== 1) return data;
  if (Array.isArray(data)) {
    return data.map((row) => (row.branchId ? row : { ...row, branchId: branchIds[0] }));
  }
  return data.branchId ? data : { ...data, branchId: branchIds[0] };
}

const basePrisma = new PrismaClient({
  log: env.isProd ? ['error', 'warn'] : ['error', 'warn'],
});

export const prisma = basePrisma.$extends({
  name: 'branch-isolation',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const ctx = getTenantContext();

        // No context (startup scripts) or explicit bypass (login / owner
        // cross-branch reports) => run untouched.
        if (!ctx || ctx.bypass) return query(args);
        if (!BRANCH_SCOPED_MODELS.has(model)) return query(args);

        const branchIds = ctx.branchIds;

        // Authenticated but with zero branches: deny by construction.
        if (!Array.isArray(branchIds) || branchIds.length === 0) {
          if (operation.startsWith('find') || operation === 'count') {
            return operation === 'findMany' ? [] : operation === 'count' ? 0 : null;
          }
          throw Object.assign(new Error('No branch scope available for this operation'), {
            status: 403,
            code: 'NO_BRANCH_SCOPE',
          });
        }

        const nextArgs = { ...args };

        if (WHERE_OPS.has(operation)) {
          nextArgs.where = scopeWhere(args?.where, branchIds);
        }

        if (CREATE_OPS.has(operation)) {
          if (operation === 'upsert') {
            nextArgs.create = stampBranch(args?.create, branchIds);
            if (nextArgs.update?.branchId) delete nextArgs.update.branchId;
          } else {
            nextArgs.data = stampBranch(args?.data, branchIds);
          }
        }

        // Block branch reassignment through a normal update.
        if (operation === 'update' || operation === 'updateMany') {
          if (nextArgs.data && 'branchId' in nextArgs.data) {
            delete nextArgs.data.branchId;
          }
        }

        const result = await query(nextArgs);

        // Defence in depth: verify what actually came back.
        if (result && typeof result === 'object' && 'branchId' in result) {
          if (result.branchId !== null && !branchIds.includes(result.branchId)) {
            return null;
          }
        }

        return result;
      },
    },
  },
});

export async function connectDatabase() {
  await basePrisma.$connect();
}

export async function disconnectDatabase() {
  await basePrisma.$disconnect();
}

/** Raw, unscoped client — for auth lookups and seeding only. */
export const rawPrisma = basePrisma;
