# 💈 Barber System — Multi-Branch Salon Management

نظام إدارة سلسلة صالونات حلاقة متعددة الفروع — عزل كامل بين الفروع، صلاحيات مرنة، تقارير قابلة للتصدير، ودعم كامل للعربية/الإنجليزية مع الوضع الليلي والنهاري.

A production-shaped SaaS for managing a chain of barber shops: strict per-branch data isolation, role-based access control, commission tracking with full history, exportable reports, and a bilingual (AR/EN) RTL-aware UI in both light and dark themes.

---

## 🚀 Quick start (one command)

Everything is pre-configured. You need only **Docker Desktop**.

```bash
git clone https://github.com/Amr-Khaled233/barber-system.git
cd barber-system
docker compose up --build
```

That's it. The stack starts, waits for PostgreSQL, applies the schema, and seeds 60 days of realistic demo data across 2 branches — **Helwan** (فرع حلوان) and **Mayo** (فرع مايو).

| Service | URL | Notes |
|---|---|---|
| **Web app** | http://localhost:5173 | React + Vite |
| **API** | http://localhost:4000/api | Express + Prisma |
| **Health check** | http://localhost:4000/api/health | |
| **Adminer** (DB GUI) | http://localhost:8082 | server `db`, user `barber`, pass `barber_secret` |
| **PostgreSQL** | localhost:**5433** | persisted in the `barber_pgdata` volume |

> Postgres is published on **5433** and Adminer on **8082** so they don't collide with a PostgreSQL instance you may already run locally. Inside the Docker network the database still listens on the standard 5432 — that's what `DATABASE_URL` points at. Change `POSTGRES_PORT` / `ADMINER_PORT` in `.env` if those are taken too.

### 🔑 Demo accounts

| Role | Email | Password |
|---|---|---|
| Owner / Super Admin | `owner@barber.local` | `Owner@1234` |
| Branch Manager — Helwan | `manager.helwan@barber.local` | `Pass@1234` |
| Branch Manager — Mayo | `manager.mayo@barber.local` | `Pass@1234` |
| Deputy Manager | `deputy.helwan@barber.local` | `Pass@1234` |
| Receptionist | `reception.helwan@barber.local` | `Pass@1234` |
| Barber | `mostafa@barber.local` | `Pass@1234` |

The login screen has one-click buttons for each demo role. Add further branches from the Branches screen as the owner.

---

## ☁️ Deploying

See **[DEPLOY.md](DEPLOY.md)** for a step-by-step Vercel guide. Both services deploy as **one project on one domain** (frontend at `/`, API at `/api`) via the root [`vercel.json`](vercel.json), with Neon for PostgreSQL — which means no CORS configuration at all. The guide also covers the serverless trade-offs and a comparison with container hosts like Render and Railway.

---

## 🏗 Architecture

```
barber system/
├── docker-compose.yml            # db + api + web + adminer
├── docker-compose.override.yml   # dev overrides: bind mounts + hot reload
├── .env                          # ready-to-run configuration
│
├── backend/                      # Node 20 · Express · Prisma · PostgreSQL
│   ├── api/index.js              # Vercel serverless entry (wraps the app)
│   ├── vercel.json               # function config + routing
│   ├── prisma/
│   │   ├── schema.prisma         # the ERD — every table carries branch_id
│   │   ├── migrations/           # committed SQL, applied by `migrate deploy`
│   │   └── seed.js               # 2 branches, 60 days of trading history
│   └── src/
│       ├── app.js                # middleware pipeline
│       ├── auth/                 # JWT + permission catalogue
│       ├── db/
│       │   ├── context.js        # AsyncLocalStorage tenant context
│       │   └── prisma.js         # ⭐ branch-isolation Prisma extension
│       ├── middleware/           # authenticate → resolveTenant → authorize
│       ├── modules/              # one folder per domain
│       └── services/             # audit, notifications, commission engine
│
└── frontend/                     # React 18 · Vite · Tailwind · Recharts
    └── src/
        ├── i18n/                 # ar.js · en.js · provider (RTL aware)
        ├── theme/                # dark/light/system provider
        ├── context/AuthContext   # session, permissions, active branch
        ├── components/           # Layout, UI kit, theme-aware charts
        └── pages/                # one page per screen, role-gated
```

---

## 🔒 How branch isolation actually works

This is the part worth reading. Isolation is **not** left to individual route handlers remembering to add `where: { branchId }`.

1. **`authenticate`** verifies the JWT and reloads the user from the database — so a suspension takes effect on the next request, not at token expiry.
2. **`resolveTenant`** computes the exact set of branch IDs the caller may touch (their memberships; all branches for the owner), honours an `X-Branch-Id` header only if it's inside that set, then runs the rest of the request inside an `AsyncLocalStorage` context.
3. **The Prisma client extension** (`backend/src/db/prisma.js`) intercepts *every* query on *every* branch-scoped model and ANDs the branch filter into the `where`, stamps `branchId` on creates, strips `branchId` from updates (so rows can't be moved between branches), and re-checks the returned row.

The result: a route handler that forgets to filter still cannot leak data. Cross-branch reads require an explicit, owner-only `runUnscoped()` call — used in exactly one place, the branch-comparison report.

```js
// Anywhere inside a request, this is already branch-filtered:
const invoices = await prisma.invoice.findMany({ where: { status: 'PAID' } });
```

---

## 👥 Roles & permissions

RBAC is a permission catalogue plus a role→permission map, with per-user overrides in the `user_permissions` table — so exceptions never need a code change.

| Role | Scope |
|---|---|
| **SUPER_ADMIN** | Every branch. Creates branches, assigns managers, sees the cross-branch comparison report. |
| **BRANCH_MANAGER** | One or more branches. Full control inside them: hire/suspend/remove staff, set commission per barber (and per service), approve join requests, view branch reports & audit log. |
| **DEPUTY_MANAGER** | Manager minus the destructive powers (no staff deletion, no commission changes, no branch edits). |
| **RECEPTIONIST** | Bookings, customers, invoices. No management screens, no reports. |
| **BARBER** | Own diary, own income, own commission rate, own reviews. Cannot see other barbers' data. |

### Sensitive actions

Deleting staff, changing a commission rate, approving an applicant, refunding an invoice and deactivating a branch all require an explicit confirmation. This is enforced **server-side** (`requireConfirmation` returns `428` without it), so it's a contract rather than a UI nicety — and each one writes an immutable entry to `audit_logs` with the before/after payload, actor, IP and user agent.

### Data preservation

Records with financial history are **archived, never destroyed**: deleting a barber who has invoices marks them `ARCHIVED` and revokes their sessions; deleting a branch with invoices deactivates it. The API tells you which happened via `{ archived: true, message }`.

---

## 💰 Commission engine

Commission is resolved per invoice line with this precedence:

```
service-specific active rule  →  barber-wide active rule  →  profile default  →  0
```

Rules are **never updated in place**. Changing a rate closes the current row (`effectiveTo = now`) and opens a new one, so `commission_rules` doubles as the historical record required for auditing. Each invoice line also stores a **frozen snapshot** of the percentage and amount — so a later rate change can never retroactively rewrite past payroll.

Example seeded setup: a barber on 40% overall, but 30% on hair colouring because of product cost.

---

## 📊 Reports

| Report | Who | Contents |
|---|---|---|
| Revenue | Manager+ | Daily/weekly/monthly trend, net profit after commission and expenses, average ticket |
| Barber performance | Manager+ | Bookings, completed, revenue produced, commission earned, rating |
| Popular services | Manager+ | Units sold and revenue per service |
| Attendance | Manager+ | Present/late/absent, hours worked, attendance rate |
| Branch comparison | **Owner only** | Side-by-side revenue, expenses, net profit, revenue per employee |
| My earnings | Barber | Own income, rate, recent work |

All support date-range filters (presets or custom) and export to **Excel** and **PDF**.

> **A note on Arabic in PDFs:** pdfkit's built-in fonts are Latin-only and do not shape Arabic script, so PDF exports use English labels. Excel exports carry both languages (the spreadsheet viewer supplies the font). This keeps every export legible instead of rendering boxes. To get fully Arabic PDFs, register an Arabic TTF (e.g. Cairo) with pdfkit and add a bidi shaping pass.

---

## 🌍 Bilingual & theming

Both were built in from the first screen, not bolted on:

- **Language** — `ar` / `en` dictionaries with dotted keys and `{{interpolation}}`. `document.dir` flips between RTL and LTR, Tailwind logical properties (`ms-`, `ps-`, `start-`, `end-`) mean the entire layout mirrors with no duplicate CSS. Arabic switches to the Cairo typeface. Bilingual records (`name` / `nameAr`) are resolved through a `pick()` helper.
- **Theme** — light / dark / follow-system. Applied via an inline script **before first paint**, so there's no flash of the wrong theme. Charts read their axis, grid and tooltip colours from the active theme rather than hard-coding light defaults.
- Both preferences persist to `localStorage` **and** the user's profile, so they follow the account to any device.

Notifications are stored bilingually (`titleEn`/`titleAr`) so each recipient reads them in their own language with no runtime translation.

---

## 📱 Responsive

Mobile-first throughout — most managers and barbers will be on a phone.

- Sidebar collapses to a slide-over drawer below `lg`
- Tables scroll horizontally with progressive column hiding (`hidden sm:table-cell` → `md` → `lg` → `xl`)
- Modals dock to the bottom of the screen on mobile, centre on desktop
- Touch targets ≥ 40px; `viewport-fit=cover` for notched devices

---

## 🛠 Development

The override file is picked up automatically, so `docker compose up` gives you hot reload on both services with the source bind-mounted (polling enabled for Docker Desktop on Windows/macOS).

```bash
docker compose up                 # dev mode: hot reload both services
docker compose -f docker-compose.yml up --build   # production-like build
docker compose logs -f api        # follow API logs
docker compose down               # stop (data survives)
docker compose down -v            # stop AND wipe the database
```

> **Switching between the two modes needs `--build`.** They build different image targets — dev runs the Vite server, production serves static files from nginx. Without `--build`, Compose reuses whichever image is already there, and the web container exits with code 127 (`npm: not found`, because nginx has no Node). Use `docker compose up -d --build` when moving between them.

### Database tasks

```bash
docker compose exec api npx prisma db push      # sync schema after editing schema.prisma
docker compose exec api npx prisma migrate dev  # create a migration
docker compose exec api node prisma/seed.js     # re-seed (idempotent — skips if seeded)
docker compose exec api npx prisma studio       # visual DB browser
```

To start completely fresh: `docker compose down -v && docker compose up --build`.

### Running without Docker

```bash
# 1. Point DATABASE_URL at a local PostgreSQL (host `localhost`, not `db`)
cd backend  && npm install && npx prisma db push && node prisma/seed.js && npm run dev
cd frontend && npm install && npm run dev
```

---

## 📡 API reference

All routes are prefixed `/api`. Everything except `/auth/*` requires `Authorization: Bearer <token>`.
Send `X-Branch-Id: <uuid>` to scope a request to one branch (the owner may omit it to span all).

<details>
<summary><b>Auth</b></summary>

| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/login` | Sign in → access + refresh token, user, permissions, branches |
| POST | `/auth/refresh` | Rotate tokens |
| POST | `/auth/logout` | Revoke refresh token |
| GET | `/auth/me` | Current session |
| PATCH | `/auth/me/preferences` | Language, theme, profile |
| PATCH | `/auth/me/password` | Change password (revokes other sessions) |
| POST | `/auth/apply` | Public barber application |
| GET | `/auth/public/branches` | Branch list for the application form |
</details>

<details>
<summary><b>Branches · Staff · Hiring</b></summary>

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/branches` | List / create |
| PATCH | `/branches/:id` | Update |
| PATCH | `/branches/:id/manager` | Assign manager in charge ⚠️ |
| PATCH | `/branches/:id/status` | Activate / deactivate ⚠️ |
| DELETE | `/branches/:id` | Delete or archive ⚠️ |
| GET/POST | `/staff` | List / create employee |
| GET | `/staff/:id` | Profile + active commission rules |
| PATCH | `/staff/:id` | Update |
| PATCH | `/staff/:id/status` | Suspend / reactivate ⚠️ |
| DELETE | `/staff/:id` | Delete or archive ⚠️ |
| PUT | `/staff/:id/commission` | Change rate ⚠️ |
| GET | `/staff/:id/commission-history` | Full rate history |
| POST | `/staff/:id/reset-password` | Issue temp password ⚠️ |
| GET | `/join-requests` | Applications (filter by status) |
| POST | `/join-requests/:id/approve` | Approve + create account ⚠️ |
| POST | `/join-requests/:id/reject` | Reject ⚠️ |

⚠️ = requires `X-Confirm-Action: true` or `confirm: true`, and writes to the audit log.
</details>

<details>
<summary><b>Operations · Reports · System</b></summary>

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/services`, `/services/categories` | Service menu |
| GET/POST | `/customers` | Client base |
| GET/POST | `/appointments` | Bookings (with double-booking guard) |
| GET | `/appointments/agenda/today` | Day view |
| PATCH | `/appointments/:id/status` | Progress a booking |
| GET/POST | `/invoices` | Sales (commission computed per line) |
| POST | `/invoices/:id/refund` | Refund ⚠️ |
| GET/POST | `/schedule/shifts` | Weekly rota |
| GET/POST | `/schedule/attendance` | Attendance records |
| POST | `/schedule/attendance/check-in` \| `check-out` | Self service |
| GET | `/reports/overview`, `/revenue`, `/barbers`, `/services`, `/attendance` | Reports |
| GET | `/reports/branch-comparison` | Owner only |
| GET | `/reports/my-earnings` | Barber's own numbers |
| GET | `/reports/export/:type?format=pdf\|xlsx` | Export |
| GET | `/system/audit` | Audit log |
| GET | `/system/notifications` | Bilingual notifications |
| GET/POST | `/system/reviews`, `/system/expenses` | Reviews & costs |
| GET | `/dashboard` | Role-shaped dashboard payload |
</details>

---

## 🧰 Stack

**Backend** — Node 20, Express 4, Prisma 5, PostgreSQL 16, JWT (access + rotating refresh, hashed at rest), bcrypt, Zod, ExcelJS, PDFKit, Helmet, rate limiting.

**Frontend** — React 18, Vite 5, Tailwind CSS 3, React Router 6, Recharts, Axios (with silent token refresh), Lucide icons.

**Infra** — Docker Compose, multi-stage Dockerfiles (nginx serves the production frontend), named volume for database persistence, healthchecks and ordered startup.

---

## 🔐 Production checklist

The defaults are tuned for a zero-friction demo. Before deploying for real:

1. Replace `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` with 32+ random bytes each
2. Change `POSTGRES_PASSWORD` and all seeded account passwords
3. Remove `.env` from version control and inject secrets through your platform
4. Delete the demo-account buttons in `frontend/src/pages/Login.jsx`
5. Set `NODE_ENV=production`. `CORS_ORIGIN` is only needed when the frontend is served from a different domain than the API — same-origin deployments are detected automatically
6. Put TLS in front of the stack and stop publishing the Postgres port
7. Switch from `prisma db push` to `prisma migrate deploy` with committed migrations

---

## 📄 License

MIT
