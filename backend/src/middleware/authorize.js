import { forbidden } from '../utils/errors.js';

/** Require ALL of the listed permissions. */
export function requirePermission(...permissions) {
  return (req, _res, next) => {
    const held = req.user?.permissions ?? [];
    const missing = permissions.filter((p) => !held.includes(p));
    if (missing.length) {
      return next(forbidden(`Missing permission: ${missing.join(', ')}`));
    }
    next();
  };
}

/** Require ANY of the listed permissions. */
export function requireAnyPermission(...permissions) {
  return (req, _res, next) => {
    const held = req.user?.permissions ?? [];
    if (!permissions.some((p) => held.includes(p))) {
      return next(forbidden(`Requires one of: ${permissions.join(', ')}`));
    }
    next();
  };
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user?.role)) {
      return next(forbidden(`Requires role: ${roles.join(' or ')}`));
    }
    next();
  };
}

/**
 * Sensitive operations (deleting staff, changing commission, approving a
 * barber) must arrive with an explicit confirmation flag. This makes
 * "are you sure?" a server-enforced contract rather than a UI nicety.
 */
export function requireConfirmation(req, _res, next) {
  const confirmed =
    req.body?.confirm === true ||
    req.body?.confirm === 'true' ||
    req.headers['x-confirm-action'] === 'true';

  if (!confirmed) {
    return next(
      Object.assign(new Error('This action requires explicit confirmation'), {
        status: 428,
        code: 'CONFIRMATION_REQUIRED',
      }),
    );
  }
  next();
}
