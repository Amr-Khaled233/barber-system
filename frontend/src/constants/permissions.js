/**
 * Mirror of the server-side permission catalogue (backend/src/auth/permissions.js).
 * The UI uses these to hide what a user cannot do; the API is still the
 * authority that enforces it.
 */
export const P = {
  BRANCH_VIEW_ALL: 'branch.view_all',
  BRANCH_CREATE: 'branch.create',
  BRANCH_UPDATE: 'branch.update',
  BRANCH_DELETE: 'branch.delete',
  BRANCH_SWITCH: 'branch.switch',

  STAFF_VIEW: 'staff.view',
  STAFF_CREATE: 'staff.create',
  STAFF_UPDATE: 'staff.update',
  STAFF_DELETE: 'staff.delete',
  STAFF_SUSPEND: 'staff.suspend',
  STAFF_ASSIGN_MANAGER: 'staff.assign_manager',

  JOIN_VIEW: 'join.view',
  JOIN_REVIEW: 'join.review',

  COMMISSION_VIEW: 'commission.view',
  COMMISSION_UPDATE: 'commission.update',
  COMMISSION_VIEW_OWN: 'commission.view_own',

  SERVICE_VIEW: 'service.view',
  SERVICE_MANAGE: 'service.manage',

  SHIFT_VIEW: 'shift.view',
  SHIFT_MANAGE: 'shift.manage',
  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MANAGE: 'attendance.manage',
  ATTENDANCE_SELF: 'attendance.self',

  CUSTOMER_VIEW: 'customer.view',
  CUSTOMER_MANAGE: 'customer.manage',
  APPOINTMENT_VIEW: 'appointment.view',
  APPOINTMENT_VIEW_OWN: 'appointment.view_own',
  APPOINTMENT_MANAGE: 'appointment.manage',
  INVOICE_VIEW: 'invoice.view',
  INVOICE_VIEW_OWN: 'invoice.view_own',
  INVOICE_MANAGE: 'invoice.manage',

  EXPENSE_MANAGE: 'expense.manage',
  REPORT_VIEW: 'report.view',
  REPORT_VIEW_OWN: 'report.view_own',
  REPORT_COMPARE_BRANCHES: 'report.compare_branches',
  REPORT_EXPORT: 'report.export',

  AUDIT_VIEW: 'audit.view',
  REVIEW_VIEW: 'review.view',
  REVIEW_MANAGE: 'review.manage',
};
