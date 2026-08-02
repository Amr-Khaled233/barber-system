/**
 * Permission catalogue + role mapping.
 *
 * Adding a capability = add a constant here and list it under the roles that
 * should own it. Per-user overrides live in the `user_permissions` table, so
 * exceptions never require a code change.
 */
export const P = {
  // Branches
  BRANCH_VIEW_ALL: 'branch.view_all',
  BRANCH_CREATE: 'branch.create',
  BRANCH_UPDATE: 'branch.update',
  BRANCH_DELETE: 'branch.delete',
  BRANCH_SWITCH: 'branch.switch',

  // Staff
  STAFF_VIEW: 'staff.view',
  STAFF_CREATE: 'staff.create',
  STAFF_UPDATE: 'staff.update',
  STAFF_DELETE: 'staff.delete',
  STAFF_SUSPEND: 'staff.suspend',
  STAFF_ASSIGN_MANAGER: 'staff.assign_manager',

  // Join requests
  JOIN_VIEW: 'join.view',
  JOIN_REVIEW: 'join.review',

  // Commission
  COMMISSION_VIEW: 'commission.view',
  COMMISSION_UPDATE: 'commission.update',
  COMMISSION_VIEW_OWN: 'commission.view_own',

  // Services
  SERVICE_VIEW: 'service.view',
  SERVICE_MANAGE: 'service.manage',

  // Scheduling
  SHIFT_VIEW: 'shift.view',
  SHIFT_MANAGE: 'shift.manage',
  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MANAGE: 'attendance.manage',
  ATTENDANCE_SELF: 'attendance.self',

  // Front desk
  CUSTOMER_VIEW: 'customer.view',
  CUSTOMER_MANAGE: 'customer.manage',
  APPOINTMENT_VIEW: 'appointment.view',
  APPOINTMENT_VIEW_OWN: 'appointment.view_own',
  APPOINTMENT_MANAGE: 'appointment.manage',
  INVOICE_VIEW: 'invoice.view',
  INVOICE_VIEW_OWN: 'invoice.view_own',
  INVOICE_MANAGE: 'invoice.manage',

  // Money & reporting
  EXPENSE_MANAGE: 'expense.manage',
  REPORT_VIEW: 'report.view',
  REPORT_VIEW_OWN: 'report.view_own',
  REPORT_COMPARE_BRANCHES: 'report.compare_branches',
  REPORT_EXPORT: 'report.export',

  // System
  AUDIT_VIEW: 'audit.view',
  REVIEW_VIEW: 'review.view',
  REVIEW_MANAGE: 'review.manage',
};

const ALL = Object.values(P);

const BARBER_PERMISSIONS = [
  P.APPOINTMENT_VIEW_OWN,
  P.INVOICE_VIEW_OWN,
  P.COMMISSION_VIEW_OWN,
  P.REPORT_VIEW_OWN,
  P.ATTENDANCE_SELF,
  P.SERVICE_VIEW,
  P.SHIFT_VIEW,
  P.REVIEW_VIEW,
];

const RECEPTIONIST_PERMISSIONS = [
  P.CUSTOMER_VIEW,
  P.CUSTOMER_MANAGE,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_MANAGE,
  P.INVOICE_VIEW,
  P.INVOICE_MANAGE,
  P.SERVICE_VIEW,
  P.STAFF_VIEW,
  P.SHIFT_VIEW,
  P.ATTENDANCE_SELF,
  P.REVIEW_VIEW,
];

const MANAGER_PERMISSIONS = [
  P.BRANCH_UPDATE,
  P.STAFF_VIEW,
  P.STAFF_CREATE,
  P.STAFF_UPDATE,
  P.STAFF_DELETE,
  P.STAFF_SUSPEND,
  P.STAFF_ASSIGN_MANAGER,
  P.JOIN_VIEW,
  P.JOIN_REVIEW,
  P.COMMISSION_VIEW,
  P.COMMISSION_UPDATE,
  P.COMMISSION_VIEW_OWN,
  P.SERVICE_VIEW,
  P.SERVICE_MANAGE,
  P.SHIFT_VIEW,
  P.SHIFT_MANAGE,
  P.ATTENDANCE_VIEW,
  P.ATTENDANCE_MANAGE,
  P.ATTENDANCE_SELF,
  P.CUSTOMER_VIEW,
  P.CUSTOMER_MANAGE,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_MANAGE,
  P.INVOICE_VIEW,
  P.INVOICE_MANAGE,
  P.EXPENSE_MANAGE,
  P.REPORT_VIEW,
  P.REPORT_EXPORT,
  P.AUDIT_VIEW,
  P.REVIEW_VIEW,
  P.REVIEW_MANAGE,
];

// Deputy = manager minus the destructive / structural powers.
const DEPUTY_PERMISSIONS = MANAGER_PERMISSIONS.filter(
  (p) =>
    ![
      P.STAFF_DELETE,
      P.STAFF_ASSIGN_MANAGER,
      P.COMMISSION_UPDATE,
      P.BRANCH_UPDATE,
    ].includes(p),
);

export const ROLE_PERMISSIONS = {
  SUPER_ADMIN: ALL,
  BRANCH_MANAGER: MANAGER_PERMISSIONS,
  DEPUTY_MANAGER: DEPUTY_PERMISSIONS,
  RECEPTIONIST: RECEPTIONIST_PERMISSIONS,
  BARBER: BARBER_PERMISSIONS,
};

/** Effective permissions = role defaults + explicit grants − explicit denies. */
export function resolvePermissions(role, overrides = []) {
  const set = new Set(ROLE_PERMISSIONS[role] ?? []);
  for (const o of overrides) {
    if (o.granted) set.add(o.permission);
    else set.delete(o.permission);
  }
  return [...set];
}

export function hasPermission(user, permission) {
  if (!user?.permissions) return false;
  return user.permissions.includes(permission);
}
