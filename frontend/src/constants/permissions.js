/**
 * Mirror of the server-side permission catalogue
 * (backend/src/auth/permissions.js). The UI uses these to hide what a user
 * cannot do; the API is still the authority that enforces it.
 */
export const P = {
  BRANCH_VIEW: 'branch.view',
  BRANCH_MANAGE: 'branch.manage',

  BARBER_VIEW: 'barber.view',
  BARBER_MANAGE: 'barber.manage',
  BARBER_SET_RATE: 'barber.set_rate',

  USER_VIEW: 'user.view',
  USER_MANAGE: 'user.manage',

  SERVICE_VIEW: 'service.view',
  SERVICE_MANAGE: 'service.manage',

  INVOICE_VIEW: 'invoice.view',
  INVOICE_CREATE: 'invoice.create',
  INVOICE_REFUND: 'invoice.refund',

  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MANAGE: 'attendance.manage',

  EXPENSE_MANAGE: 'expense.manage',
  REPORT_VIEW: 'report.view',
  REPORT_COMMISSION: 'report.commission',
  REPORT_EXPORT: 'report.export',

};
