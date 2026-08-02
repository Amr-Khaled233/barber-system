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
        memberships: { select: { branchId: true, role: true, isPrimary: true } },
        extraPermissions: { select: { permission: true, granted: true, branchId: true } },
        primaryBranch: { select: { id: true, name: true, nameAr: true, code: true, currency: true } },
      },
    });

    if (!user) throw unauthorized('Account no longer exists');
    if (user.status === 'SUSPENDED') throw forbidden('Your account has been suspended');
    if (user.status === 'PENDING') throw forbidden('Your account is awaiting approval');
    if (user.status === 'ARCHIVED') throw forbidden('Your account has been deactivated');

    const isSuperAdmin = user.role === 'SUPER_ADMIN';

    // Branches this user may ever reach.
    const allowedBranchIds = isSuperAdmin
      ? null // null => every branch
      : [
          ...new Set(
            [user.primaryBranchId, ...user.memberships.map((m) => m.branchId)].filter(Boolean),
          ),
        ];

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      fullNameAr: user.fullNameAr,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
      language: user.language,
      theme: user.theme,
      isSuperAdmin,
      primaryBranchId: user.primaryBranchId,
      primaryBranch: user.primaryBranch,
      allowedBranchIds,
      memberships: user.memberships,
      permissions: resolvePermissions(user.role, user.extraPermissions),
    };

    next();
  } catch (err) {
    next(err);
  }
}
