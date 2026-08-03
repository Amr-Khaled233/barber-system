import { rawPrisma } from '../db/prisma.js';
import { verifyAccessToken } from '../auth/tokens.js';
import { resolvePermissions } from '../auth/permissions.js';
import { unauthorized, forbidden } from '../utils/errors.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  if (req.cookies?.access_token) return req.cookies.access_token;
  return null;
}

/**
 * Verifies the JWT, reloads the user (so suspensions take effect immediately),
 * and computes the branch scope + effective permissions for the request.
 */
export async function authenticate(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) throw unauthorized('Missing access token');

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw unauthorized('Invalid or expired access token');
    }

    // Deliberately uses the raw client: the tenant scope isn't known yet.
    const user = await rawPrisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        branch: { select: { id: true, name: true, nameAr: true, code: true, currency: true } },
      },
    });

    if (!user) throw unauthorized('Account no longer exists');
    if (user.status === 'SUSPENDED') throw forbidden('Your account has been suspended');
    if (user.status === 'ARCHIVED') throw forbidden('Your account has been deactivated');

    const isOwner = user.role === 'OWNER';

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      fullNameAr: user.fullNameAr,
      role: user.role,
      status: user.status,
      language: user.language,
      theme: user.theme,
      isOwner,
      // Owner reaches every branch; a cashier reaches exactly one.
      branchId: user.branchId,
      branch: user.branch,
      allowedBranchIds: isOwner ? null : user.branchId ? [user.branchId] : [],
      permissions: resolvePermissions(user.role),
    };

    next();
  } catch (err) {
    next(err);
  }
}
