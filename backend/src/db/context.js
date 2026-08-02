import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Request-scoped tenant context.
 *
 * Every HTTP request runs inside `tenantStore.run(...)`, carrying the set of
 * branches the authenticated user is allowed to touch. The Prisma extension in
 * ./prisma.js reads this store and rewrites every query accordingly, so data
 * isolation does not depend on individual route handlers remembering to filter.
 */
export const tenantStore = new AsyncLocalStorage();

export function getTenantContext() {
  return tenantStore.getStore() ?? null;
}

/** Run `fn` with a tenant context attached. */
export function runWithTenant(context, fn) {
  return tenantStore.run(context, fn);
}

/**
 * Escape hatch for genuinely global work (login lookups, seeding, super-admin
 * cross-branch reports). Use deliberately and sparingly.
 */
export function runUnscoped(fn) {
  return tenantStore.run({ bypass: true, branchIds: null, userId: null }, fn);
}
