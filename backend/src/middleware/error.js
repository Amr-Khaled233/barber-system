import { ZodError } from 'zod';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.originalUrl} not found` },
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }

  // Prisma known errors -> friendly messages
  if (err?.code === 'P2002') {
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'A record with these details already exists',
        details: err.meta?.target,
      },
    });
  }
  if (err?.code === 'P2025') {
    return res
      .status(404)
      .json({ error: { code: 'NOT_FOUND', message: 'Record not found or outside your branch' } });
  }
  if (err?.code === 'P2003') {
    return res.status(409).json({
      error: { code: 'FK_CONSTRAINT', message: 'Related records must be removed first' },
    });
  }

  const status = err.status ?? 500;
  if (status >= 500) {
    console.error('[error]', err);
  }

  res.status(status).json({
    error: {
      code: err.code ?? 'INTERNAL_ERROR',
      message: status >= 500 && env.isProd ? 'Something went wrong' : err.message,
      ...(err.details ? { details: err.details } : {}),
      ...(env.isProd ? {} : { stack: status >= 500 ? err.stack : undefined }),
    },
  });
}
