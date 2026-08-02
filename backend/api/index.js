/**
 * Vercel serverless entry point.
 *
 * Vercel runs functions, not long-lived servers, so `src/server.js` (which
 * calls `app.listen`) is bypassed entirely here — we export the Express app
 * as a request handler instead. Docker and local development still use
 * server.js unchanged.
 *
 * The app is created once per warm instance, so Prisma's connection is reused
 * across invocations that land on the same container.
 */
import { createApp } from '../src/app.js';

const app = createApp();

export default function handler(req, res) {
  // Every route in this API lives under /api. Depending on how the platform
  // routes the request, the prefix may or may not already be present, so
  // normalise it to exactly one leading /api before Express matches.
  let url = req.url || '/';
  if (!url.startsWith('/api/') && url !== '/api') {
    url = `/api${url.startsWith('/') ? url : `/${url}`}`;
  }
  req.url = url;

  return app(req, res);
}

// Node runtime (not Edge): Prisma, AsyncLocalStorage and PDFKit all need it.
export const config = {
  api: {
    // Express parses the body itself; Vercel must not consume the stream first.
    bodyParser: false,
    externalResolver: true,
  },
};
