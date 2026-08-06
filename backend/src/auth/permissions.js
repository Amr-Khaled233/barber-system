/**
 * Permission catalogue + role mapping.
 *
 * The system has exactly two kinds of account:
 *   OWNER   — every branch, full control, sees the money
 *   CASHIER — one branch, writes invoices, nothing else
 *
 * Barbers are not accounts at all; they are records the owner manages.
 */
export const P = {
  // Branches
  BRANCH_VIEW: 'branch.view',
  BRANCH_MANAGE: 'branch.manage',

  // Barbers (payroll records, not logins)
  BARBER_VIEW: 'barber.view',
  BARBER_MANAGE: 'barber.manage',
  BARBER_SET_RATE: 'barber.set_rate',

  // Cashier accounts
  USER_VIEW: 'user.view',
  USER_MANAGE: 'user.manage',

  // Catalogue
  SERVICE_VIEW: 'service.view',
  SERVICE_MANAGE: 'service.manage',

  // Billing
  INVOICE_VIEW: 'invoice.view',
  INVOICE_CREATE: 'invoice.create',
  INVOICE_REFUND: 'invoice.refund',

  // Attendance
  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MANAGE: 'attendance.manage',

  // Money & reporting
  EXPENSE_MANAGE: 'expense.manage',
  REPORT_VIEW: 'report.view',
  REPORT_COMMISSION: 'report.commission',
  REPORT_EXPORT: 'report.export',

};

const ALL = Object.values(P);

/**
 * A cashier can do exactly one job: take money and record who did the work.
 * They can see the branch's barbers and services because an invoice needs
 * both — but not the rates, the totals, or anyone else's numbers.
 */
const CASHIER_PERMISSIONS = [
  P.BRANCH_VIEW,
  P.BARBER_VIEW,
  P.SERVICE_VIEW,
  P.INVOICE_VIEW,
  P.INVOICE_CREATE,
  // The cashier is the one actually behind the counter when barbers arrive,
  // so they record attendance. The owner may not be on site at all.
  P.ATTENDANCE_VIEW,
  P.ATTENDANCE_MANAGE,
];

export const ROLE_PERMISSIONS = {
  OWNER: ALL,
  CASHIER: CASHIER_PERMISSIONS,
};

export function resolvePermissions(role) {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function hasPermission(user, permission) {
  return Boolean(user?.permissions?.includes(permission));
}
