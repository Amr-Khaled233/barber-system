# 🚀 Deploying to Vercel

النشر على Vercel — دليل خطوة بخطوة.

The project deploys as **one Vercel project containing two services**, using Vercel's [Services](https://vercel.com/docs/services) feature. Vercel does not host PostgreSQL, so the database lives elsewhere.

| Piece | Where it goes |
|---|---|
| Frontend + Backend | **One** Vercel project, two services, one domain |
| PostgreSQL | **External** — [Neon](https://neon.tech) free tier (recommended) |

The root [`vercel.json`](vercel.json) declares both services and the routing between them:

```
https://your-app.vercel.app/          →  frontend service (Vite SPA)
https://your-app.vercel.app/api/...   →  backend service (Express)
```

**The payoff is that both run on the same origin, so there is no CORS at all.** No `CORS_ORIGIN` to configure, no preflight failures, no mismatch between `https://` and `http://` — an entire category of deployment bugs simply doesn't exist. `VITE_API_URL` becomes the relative path `/api`.

Everything needed is already committed: the root `vercel.json`, real Prisma migration files, and a `PORT`-aware server entrypoint.

---

## Step 1 — Create the database (Neon)

1. Sign up at [neon.tech](https://neon.tech) → **Create project** → pick a region near your users.
2. Open **Connection Details** and copy **both** connection strings:

   - **Pooled** (has `-pooler` in the host) → this becomes `DATABASE_URL`
   - **Direct** (no `-pooler`) → this becomes `DIRECT_URL`

```
DATABASE_URL="postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connection_limit=1&connect_timeout=30"
DIRECT_URL="postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require&connect_timeout=30"
```

> **Two edits to what Neon hands you — both are required:**
>
> 1. **Delete `channel_binding=require`.** Neon includes it by default and Prisma's Postgres driver does not support it. Migrations still work (they use the direct URL), so this surfaces later as a runtime connection failure on Vercel, which is a confusing place to debug it.
> 2. **Add `connect_timeout=30`.** Neon's free tier suspends the compute when idle, and waking it takes 5–10 seconds. Prisma waits only 5 by default and gives up with `P1001: Can't reach database server` — even though the server is perfectly reachable. This is the single most common failure when first connecting.

> **Why two URLs?** Each serverless invocation can open its own database connection, and a few hundred cold starts will exhaust Postgres' connection limit. The pooled URL puts pgbouncer in front to prevent that. Migrations, however, can't run through a transaction pooler — they need the direct one. `connection_limit=1` tells Prisma not to build its own pool on top of the pooler.

Any managed Postgres works (Supabase, Railway, RDS). If yours has no pooler, set `DIRECT_URL` to the same value as `DATABASE_URL`.

---

## Step 2 — Push the schema and seed

Run this **once, from your machine**, pointing at the production database:

```bash
cd backend

# Windows PowerShell
$env:DATABASE_URL="<pooled url>"; $env:DIRECT_URL="<direct url>"
npx prisma migrate deploy
node prisma/seed.js

# macOS / Linux
DATABASE_URL="<pooled url>" DIRECT_URL="<direct url>" npx prisma migrate deploy
DATABASE_URL="<pooled url>" DIRECT_URL="<direct url>" node prisma/seed.js
```

`migrate deploy` creates all 12 tables. The seed adds two branches — **Helwan** and **Mayo** — with barbers, a cashier each, services, and 60 days of trading history.

The seed is idempotent: it detects an existing owner account and skips, so re-running changes nothing. To wipe everything and start over:

```bash
npx prisma migrate reset --force      # drops, re-migrates, re-seeds
```

> **Skip the seed for a real deployment.** It creates demo staff with known passwords. Instead seed nothing and create your owner account manually (see *Going live for real* below), then add branches from the UI.

---

## Step 3 — Deploy

In Vercel: **Add New → Project → Import** your GitHub repo.

Vercel reads the root `vercel.json`, detects both services, and shows them under **Application Preset → Services**:

```
barber-system
├── frontend   Vite      /
└── backend    Express   /api
```

**Leave Root Directory alone.** In services mode the root of the repo *is* the project root — each service points at its own folder via the `root` key in `vercel.json`. Setting a Root Directory here would hide the config file.

Add these **Environment Variables** (Production + Preview):

| Name | Value |
|---|---|
| `DATABASE_URL` | pooled Neon URL |
| `DIRECT_URL` | direct Neon URL |
| `JWT_ACCESS_SECRET` | 32+ random chars — **generate a new one** |
| `JWT_REFRESH_SECRET` | 32+ random chars — **different from the above** |
| `JWT_ACCESS_TTL` | `15m` |
| `JWT_REFRESH_TTL` | `7d` |
| `NODE_ENV` | `production` |
| `VITE_API_URL` | `/api` |
| `APP_URL` | `https://<your-app>.vercel.app` — where password-reset links point |
| `SMTP_HOST` | e.g. `smtp.gmail.com` (leave unset to disable sending) |
| `SMTP_PORT` | `587` |
| `SMTP_USER` | your sending address |
| `SMTP_PASS` | Gmail **App Password**, not your account password |

> `NODE_ENV=production` makes npm skip `devDependencies`, which is where `vite` and the `prisma` CLI live. Both services therefore install with `npm install --include=dev` — already set in `vercel.json`, nothing for you to do.

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Environment variables are shared across both services in one project, which is why the frontend's `VITE_API_URL` sits in the same list.

> **No `CORS_ORIGIN` needed.** Both services answer on one domain, so requests are same-origin. The API recognises this automatically by comparing the `Origin` header against its own forwarded host. Only set `CORS_ORIGIN` if you later serve the frontend from a *different* domain.

Hit **Deploy**, then check both surfaces:

```
https://<your-app>.vercel.app/api/health   → {"status":"ok", ...}
https://<your-app>.vercel.app/             → the login screen
```

Log in and you're done. ✅

---

## What changes on serverless

These are real behavioural differences from the Docker setup — worth knowing before you rely on them.

**Cold starts.** The first request after idle spins up a container and initialises Prisma: expect **1–3 seconds**. Warm requests are normal speed. Vercel's free tier idles aggressively, so the first login of the day is slow.

**Rate limiting is weaker.** `express-rate-limit` keeps counters in memory, and every serverless instance has its own. The limits still work per-instance but are much looser overall. For real protection use Vercel's WAF, or move the limiter to Redis (`rate-limit-redis` + Upstash).

**Request timeout.** A PDF/Excel export over a very wide date range on a large dataset can exceed the platform limit (60s on Hobby, longer on Pro). Narrow the range, or add a `functions` block with a higher `maxDuration` inside the `backend` service in `vercel.json`.

**No background work.** Anything that needs to outlive a request (scheduled reports, cleanup jobs) needs [Vercel Cron](https://vercel.com/docs/cron-jobs) rather than an in-process timer.

**Migrations run on every deploy.** `vercel-build` calls `prisma migrate deploy`. It's idempotent, so re-deploying is safe, but if you'd rather no deploy ever touch the schema, change `backend/package.json`:

```json
"vercel-build": "prisma generate"
```

and run migrations manually from your machine as in step 2.

---

## Is Vercel the right host for this?

Honestly: **the frontend, yes — unreservedly.** For the backend it's a reasonable fit but not the natural one. This API was designed as a long-running container: it holds database connections, keeps rate-limit state in memory, and generates PDFs in-process. All of that works here, but with the caveats above.

If the cold starts or the rate limiting bother you, a container host suits the backend better:

| Option | Notes |
|---|---|
| **Frontend on Vercel + backend on [Render](https://render.com)** | Render runs the existing `backend/Dockerfile` unchanged and offers managed Postgres. Best of both. |
| **[Railway](https://railway.app)** | Reads `docker-compose.yml` closely; Postgres included. Quickest lift-and-shift. |
| **Fly.io / a VPS** | Full Docker Compose, closest to how it runs locally. |

The Vercel path in this guide is fully working and tested — this is a fit note, not a warning.

---

## Going live for real

The repo ships with demo defaults for zero-friction setup. Before real use:

1. **Generate fresh JWT secrets** — never reuse the ones in `.env`.
2. **Don't run the seed.** Create your owner account directly instead:
   ```bash
   cd backend
   DATABASE_URL="<url>" DIRECT_URL="<url>" node -e "
   const {PrismaClient}=require('@prisma/client');const bcrypt=require('bcryptjs');
   const p=new PrismaClient();
   p.user.create({data:{
     email:'you@yourdomain.com',
     passwordHash:bcrypt.hashSync('CHANGE_THIS_PASSWORD',10),
     fullName:'Owner', role:'SUPER_ADMIN', status:'ACTIVE'
   }}).then(u=>console.log('created',u.email)).finally(()=>p.\$disconnect());
   "
   ```
3. **Remove the demo login buttons** — delete the `DEMO_ACCOUNTS` array and the block that renders it in `frontend/src/pages/Login.jsx`.
4. **Stop committing `.env`.** Add it to `.gitignore`, `git rm --cached .env`, and keep secrets only in Vercel.
5. **Point `CORS_ORIGIN` at your real domain** — not `*`, not a preview URL.
6. Add a custom domain in Vercel (both projects) and update `VITE_API_URL` / `CORS_ORIGIN` to match.

---

## Troubleshooting

**`PrismaClientInitializationError` / "Query engine not found"**
The RHEL engine isn't in the bundle. Confirm `backend/prisma/schema.prisma` has `binaryTargets = ["native", "rhel-openssl-3.0.x"]`, then redeploy **without** the build cache (Deployments → ⋯ → Redeploy → untick *Use existing Build Cache*).

**"Too many connections"**
`DATABASE_URL` is the direct URL rather than the pooled one. It must contain `-pooler` and `connection_limit=1`.

**CORS errors in the browser console**
`CORS_ORIGIN` on the backend doesn't exactly match the frontend origin. It's an exact string match — `https://` vs `http://` and any trailing slash both matter. Redeploy the backend after changing it.

**Login works, then every request 401s**
`VITE_API_URL` is missing the `/api` suffix, so the token refresh call hits the wrong path.

**404 on every API route**
A Root Directory was set on the project, so Vercel never saw the root `vercel.json`. Clear it — in services mode the repo root is the project root.

**Vercel says "vercel.json required to deploy projects with multiple services"**
The root `vercel.json` is missing or wasn't committed. Push it and press **Refresh** on the import screen.

**Build fails with `vite: command not found` (or `prisma: not found`)**
Setting `NODE_ENV=production` as an environment variable makes npm skip `devDependencies` during install — and `vite`, `tailwindcss` and the `prisma` CLI all live there. The give-away is the install log: roughly 76 packages instead of ~195 for the frontend.

Both services already pin `installCommand` to `npm install --include=dev` in `vercel.json`, which fixes it regardless of `NODE_ENV`. If you hit this in a project of your own, either use that flag or drop the explicit `NODE_ENV` variable — Vercel sets it correctly on its own.

**The backend service fails to start**
The `backend` service uses `entrypoint: "src/server.js"`, which binds to `process.env.PORT`. If your Vercel account runs Express services as functions rather than a server, switch the entrypoint to the serverless handler that's also committed:

```json
"backend": {
  "root": "backend/",
  "entrypoint": "api/index.js",
  "functions": {
    "api/index.js": {
      "memory": 1024,
      "maxDuration": 30,
      "includeFiles": "node_modules/{.prisma/client,pdfkit/js/data}/**"
    }
  }
}
```

**PDF export returns a 500**
Only applies to the serverless-handler variant above: PDFKit's font metrics are loaded from a constructed path that dependency tracing misses. Keep `node_modules/pdfkit/js/data/**` in `includeFiles`. Running as a server (the default) has the full `node_modules`, so this can't happen.

**`P1001: Can't reach database server` — but the host is reachable**
Almost always Neon's idle compute waking up more slowly than Prisma's 5-second default. Add `connect_timeout=30` to both URLs and run the command again; the failed attempt itself wakes the database, so a retry usually succeeds. Confirm it really is a timeout rather than a network block:

```powershell
# DNS resolves?
Resolve-DnsName ep-xxx.region.aws.neon.tech

# Port open?
(New-Object System.Net.Sockets.TcpClient).Connect('ep-xxx.region.aws.neon.tech', 5432)
```

If both succeed and Prisma still can't connect, it's the timeout — not the network.

**Migrations fail with P3005 ("database schema is not empty")**
The database already has tables but no migration history — typically from an earlier `prisma db push`. Baseline it once:
```bash
npx prisma migrate resolve --applied 20260802000000_init
```
