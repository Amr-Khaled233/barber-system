export class AppError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST', details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (msg = 'Invalid request', details) =>
  new AppError(msg, 400, 'BAD_REQUEST', details);

export const unauthorized = (msg = 'Authentication required') =>
  new AppError(msg, 401, 'UNAUTHORIZED');

export const forbidden = (msg = 'You do not have access to this resource') =>
  new AppError(msg, 403, 'FORBIDDEN');

export const notFound = (msg = 'Resource not found') => new AppError(msg, 404, 'NOT_FOUND');

export const conflict = (msg = 'Resource already exists') => new AppError(msg, 409, 'CONFLICT');

/** Wrap async route handlers so rejections reach the error middleware. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
