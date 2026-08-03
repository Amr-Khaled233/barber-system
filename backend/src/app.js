import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import { env } from './config/env.js';
import { authenticate } from './middleware/authenticate.js';
import { resolveTenant } from './middleware/tenant.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

import authRoutes from './modules/auth/auth.routes.js';
import branchRoutes from './modules/branches/branch.routes.js';
import staffRoutes from './modules/staff/staff.routes.js';
import joinRequestRoutes from './modules/join-requests/joinRequest.routes.js';
import serviceRoutes from './modules/services/service.routes.js';
import customerRoutes from './modules/customers/customer.routes.js';
import appointmentRoutes from './modules/appointments/appointment.routes.js';
import invoiceRoutes from './modules/invoices/invoice.routes.js';
import scheduleRoutes from './modules/schedule/schedule.routes.js';
import reportRoutes from './modules/reports/report.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import systemRoutes from './modules/system/system.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;

      // Behind a proxy the real host arrives in the forwarded headers.
      const proto = req.headers['x-forwarded-proto']?.split(',')[0].trim();
      const host = req.headers['x-forwarded-host']?.split(',')[0].trim() || req.headers.host;
      const selfOrigin = host ? `${proto || req.protocol || 'http'}://${host}` : null;

      // Three cases are allowed:
      //   • no Origin at all (curl, server-to-server)
      //   • the request came from this same deployment — which is what happens
      //     when the frontend and API share one domain, so that setup needs no
      //     CORS configuration whatsoever
      //   • an origin explicitly listed in CORS_ORIGIN (separate domains)
      const allowed = !origin || origin === selfOrigin || env.corsOrigins.includes(origin);

      // Deny by withholding the header rather than throwing: the browser blocks
      // it correctly, and a rejected origin no longer surfaces as a 500.
      callback(null, {
        origin: allowed,
        credentials: true,
        exposedHeaders: ['Content-Disposition'],
      });
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(morgan(env.isProd ? 'combined' : 'dev'));

  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      max: env.isProd ? 300 : 5000,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // ---------------------------------------------------------------- health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'barber-system-api', time: new Date().toISOString() });
  });

  // ------------------------------------------------------------ public API
  app.use('/api/auth', authRoutes);

  // ------------------------------------------------- authenticated + scoped
  // Order matters: identify the user, resolve their branch scope, then route.
  // Every handler below runs inside the tenant AsyncLocalStorage context.
  const secured = [authenticate, resolveTenant];

  app.use('/api/dashboard', ...secured, dashboardRoutes);
  app.use('/api/branches', ...secured, branchRoutes);
  app.use('/api/staff', ...secured, staffRoutes);
  app.use('/api/join-requests', ...secured, joinRequestRoutes);
  app.use('/api/services', ...secured, serviceRoutes);
  app.use('/api/customers', ...secured, customerRoutes);
  app.use('/api/appointments', ...secured, appointmentRoutes);
  app.use('/api/invoices', ...secured, invoiceRoutes);
  app.use('/api/schedule', ...secured, scheduleRoutes);
  app.use('/api/reports', ...secured, reportRoutes);
  app.use('/api/system', ...secured, systemRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
