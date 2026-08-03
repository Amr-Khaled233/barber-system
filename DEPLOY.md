# 🚀 Deploying to Vercel

النشر على Vercel — دليل خطوة بخطوة.

Vercel runs **serverless functions**, not long-running containers, and it does not host PostgreSQL. So the deployment splits into three pieces:

| Piece | Where it goes |
|---|---|
| Frontend (Vite SPA) | Vercel project #1 — root directory `frontend` |
| Backend (Express) | Vercel project #2 — root directory `backend` |
| PostgreSQL | **External** — [Neon](https://neon.tech) free tier (recommended) |

Everything needed is already committed: `backend/api/index.js`, `backend/vercel.json`, `frontend/vercel.json`, and real Prisma migration files.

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

`migrate deploy` creates all 22 tables. The seed is idempotent — it detects an existing owner account and skips, so re-running is safe.

> **Skip the seed for a real deployment.** It creates demo staff with known passwords. Instead seed nothing and create your owner account manually (see *Going live for real* below).

---

## Step 3 — Deploy the backend

In Vercel: **Add New → Project → Import** your GitHub repo.

| Setting | Value |
|---|---|
| **Root Directory** | `backend` ← **must be set**, or Vercel builds the wrong folder |
| Framework Preset | Other |
| Build / Install commands | leave blank — `backend/vercel.json` supplies them |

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
| `CORS_ORIGIN` | frontend URL — fill in after step 4, then redeploy |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Deploy, then confirm it's alive:

```
https://<your-api>.vercel.app/api/health
→ {"status":"ok","service":"barber-system-api", ...}
```

---

## Step 4 — Deploy the frontend

**Add New → Project** → same repo again (a second Vercel project).

| Setting | Value |
|---|---|
| **Root Directory** | `frontend` |
| Framework Preset | Vite (auto-detected) |

One environment variable:

| Name | Value |
|---|---|
| `VITE_API_URL` | `https://<your-api>.vercel.app/api` ← note the trailing `/api` |

> Vite inlines env vars at **build time**, not runtime. Changing `VITE_API_URL` requires a redeploy, not just a restart.

---

## Step 5 — Close the CORS loop

Go back to the **backend** project → Settings → Environment Variables → set:

```
CORS_ORIGIN = https://<your-frontend>.vercel.app
```

Redeploy the backend. Multiple origins are comma-separated (no spaces):

```
CORS_ORIGIN = https://app.example.com,https://barber-system.vercel.app
```

Open the frontend and log in. Done. ✅

---

## What changes on serverless

These are real behavioural differences from the Docker setup — worth knowing before you rely on them.

**Cold starts.** The first request after idle spins up a container and initialises Prisma: expect **1–3 seconds**. Warm requests are normal speed. Vercel's free tier idles aggressively, so the first login of the day is slow.

**Rate limiting is weaker.** `express-rate-limit` keeps counters in memory, and every serverless instance has its own. The limits still work per-instance but are much looser overall. For real protection use Vercel's WAF, or move the limiter to Redis (`rate-limit-redis` + Upstash).

**Request timeout.** Set to 30s in `backend/vercel.json`. A PDF/Excel export over a very wide date range on a large dataset could exceed it. Raise `maxDuration` (max 60s on Hobby, 300s on Pro) or narrow the range.

**No background work.** Anything that needs to outlive a request (scheduled reports, cleanup jobs) needs [Vercel Cron](https://vercel.com/docs/cron-jobs) rather than an in-process timer.

**Migrations don't run on deploy by default.** `vercel-build` does call `prisma migrate deploy`, but if you'd rather not have a deploy touch the schema, change `backend/package.json`:

```json
"vercel-build": "prisma generate"
```

and run migrations manually from your machine as in step 2.

---

## Is Vercel the right host for this?

Honestly: **the frontend, yes — unreservedly.** For the backend it's a reasonable fit but not the natural one. This API was designed as a long-running container: it holds database connections, keeps rate-limit state in memory, and generates PDFs in-process. All of that works on serverless, but with the caveats above.

If the cold starts or the rate limiting bother you, a container host suits the backend better and takes less configuration than what's described here:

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
Root Directory isn't set to `backend`, so `vercel.json` and `api/index.js` were never picked up.

**PDF export returns a 500**
PDFKit's font metrics files weren't traced into the bundle. `backend/vercel.json` already handles this via `includeFiles`; if you edited that file, make sure `node_modules/pdfkit/js/data/**` is still included.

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
