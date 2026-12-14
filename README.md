# 💈 Barber System — Multi-Branch Salon Billing & Commission

![barber-system cover](docs/cover.png)

Multi-branch billing and commission system · run it locally with one command: `docker compose up --build`.

نظام إدارة سلسلة صالونات حلاقة متعددة الفروع — الكاشير بيعمل الفاتورة ويختار مين اللي حلق، والنسبة بتتحسب تلقائي، والمالك بيشوف كل حلاق حلق كام ودخّل كام وليه كام.

Billing and commission tracking for a chain of barber shops. A cashier writes the invoice and picks who did the cut; the commission is computed automatically. The owner sets each barber's rate and sees exactly what everyone earned. Strict per-branch data isolation, bilingual (AR/EN) RTL-aware UI, light and dark themes.

---

## 🚀 Quick start (one command)

Everything is pre-configured. You need only **Docker Desktop**. Copy the example environment first; its values are for local development only.

```bash
git clone https://github.com/Amr-Khaled233/barber-system.git
cd barber-system
cp .env.example .env
docker compose up --build
```

The stack starts, waits for PostgreSQL, applies the schema, and seeds 60 days of trading history across 2 branches — **Helwan** (فرع حلوان) and **Mayo** (فرع مايو).

| Service | URL | Notes |
|---|---|---|
| **Web app** | http://localhost:5173 | React + Vite |
| **API** | http://localhost:4000/api | Express + Prisma |
| **Health check** | http://localhost:4000/api/health | |
| **Adminer** (DB GUI) | http://localhost:8082 | server `db`, user `barber`, pass `barber_secret` |
| **PostgreSQL** | localhost:**5433** | persisted in the `barber_pgdata` volume |

> Postgres is on **5433** and Adminer on **8082** so they don't collide with a local PostgreSQL. Inside Docker the database still listens on 5432 — that's what `DATABASE_URL` points at.

### 🔑 Demo accounts

| Role | Email | Password |
|---|---|---|
| Owner (all branches) | `owner@barber.local` | `Owner@1234` |
| Cashier — Helwan | `cashier.helwan@barber.local` | `Pass@1234` |
| Cashier — Mayo | `cashier.mayo@barber.local` | `Pass@1234` |

---

## 👥 Two roles, and barbers are not one of them

| Role | Scope |
|---|---|
| **OWNER** | Every branch. Creates branches, barbers and cashier accounts, sets each barber's commission rate, sees all the money. |
| **CASHIER** | One branch. Writes invoices — picks the services performed and which barber did them — and nothing else. Never sees rates, commissions or totals. |

**A barber has no account.** They are a payroll record the owner creates: a name, a branch, a commission rate. No email, no password, no login. The cashier just selects them on the invoice so the commission lands in the right place.

This is enforced, not just hidden: the API strips commission fields out of every response a cashier receives, and returns `403` for the rate, report, audit and account-management endpoints.

---

## 💰 How the commission works

1. The owner sets a rate per barber — say Mostafa at 45%.
2. The cashier writes an invoice, picks the services, and picks the barber.
3. Each line stores a **frozen snapshot** of the rate and the amount at that moment.
4. The commissions tab shows, per barber: jobs done, revenue brought in, rate, and what they're owed.

The snapshot matters. Change a barber's rate today and last month's payroll does not move — the numbers already banked stay exactly as they were. Rates are also never overwritten: changing one closes the current row and opens a new one, so `barber_rate_history` is a full audit trail of who changed what and when.

A single invoice can be split across barbers — each line carries its own barber, for when two people worked on the same customer.

---

## 🔒 How branch isolation actually works

Isolation is **not** left to route handlers remembering to add `where: { branchId }`.

1. **`authenticate`** verifies the JWT and reloads the user from the database — so a suspension takes effect on the next request, not at token expiry.
2. **`resolveTenant`** computes the branch IDs the caller may touch (all of them for the owner, exactly one for a cashier), honours an `X-Branch-Id` header only if it's inside that set, then runs the rest of the request inside an `AsyncLocalStorage` context.
3. **A Prisma client extension** (`backend/src/db/prisma.js`) intercepts *every* query on *every* branch-scoped model: it ANDs the branch filter into the `where`, stamps `branchId` on creates, strips `branchId` from updates so rows can't be moved between branches, and re-checks the row that comes back.

A handler that forgets to filter still cannot leak. Cross-branch reads need an explicit, owner-only `runUnscoped()` — used in exactly one place, the branch-comparison report.

```js
// Anywhere inside a request, this is already branch-filtered:
const invoices = await prisma.invoice.findMany({ where: { status: 'PAID' } });
```

---

## 🔑 Passwords

Stored as bcrypt hashes, never in plaintext, and **nobody can set someone else's password** — not even the owner.

A user who forgets theirs uses **Forgot password**: the API emails a single-use link, valid for 60 minutes. Only the SHA-256 hash of the token is stored, so a database leak can't be replayed into an account takeover. Using the link signs every existing session out.

Configure SMTP in `.env` to send for real (Gmail needs an [App Password](https://support.google.com/accounts/answer/185833), not your account password):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=your-16-char-app-password
APP_URL=https://your-app.vercel.app
```

Leave `SMTP_HOST` empty and nothing is sent — the link is printed to the API log instead, so the flow still works locally with no inbox to set up. The UI says so explicitly rather than leaving you waiting for mail that isn't coming.

---

## 🏗 Architecture

```
barber system/
├── vercel.json                   # one project, two services, one domain
├── docker-compose.yml            # db + api + web + adminer
├── docker-compose.override.yml   # dev overrides: bind mounts + hot reload
├── .env.example                  # local configuration; copy to .env
│
├── backend/                      # Node 20 · Express · Prisma · PostgreSQL
│   ├── api/index.js              # serverless entry (fallback — see DEPLOY.md)
│   ├── scripts/vercel-build.js   # generate + migrate, tolerant of setup gaps
│   ├── prisma/
│   │   ├── schema.prisma         # the ERD — every table carries branch_id
│   │   ├── migrations/           # committed SQL, applied by `migrate deploy`
│   │   └── seed.js               # 2 branches, 60 days of history
│   └── src/
│       ├── app.js                # middleware pipeline
│       ├── auth/                 # JWT + permission catalogue
│       ├── db/
│       │   ├── context.js        # AsyncLocalStorage tenant context
│       │   └── prisma.js         # ⭐ branch-isolation Prisma extension
│       ├── middleware/           # authenticate → resolveTenant → authorize
│       ├── modules/              # auth · branches · barbers · users ·
│       │                         # services · invoices · reports · system
│       └── services/             # audit, mailer, commission engine
│
└── frontend/                     # React 18 · Vite · Tailwind · Recharts
    └── src/
        ├── i18n/                 # ar.js · en.js · provider (RTL aware)
        ├── theme/                # dark/light/system provider
        ├── context/AuthContext   # session, permissions, active branch
        ├── components/           # Layout, UI kit, theme-aware charts
        └── pages/                # one page per screen, permission-gated
```

---

## 📊 Screens

| Screen | Owner | Cashier |
|---|:---:|:---:|
| Dashboard | ✅ money + trend + top barbers | ✅ today's till only |
| Invoices | ✅ | ✅ **create** |
| Barbers | ✅ manage + rates | 👁 names only, to pick on an invoice |
| Commissions | ✅ | — |
| Services | ✅ manage | 👁 to pick on an invoice |
| Branches · Cashiers · Reports · Expenses · Audit | ✅ | — |

Reports cover revenue, commissions, service sales and a branch comparison, with date filters and **PDF / Excel** export.

> **Arabic in PDFs:** pdfkit's built-in fonts are Latin-only and don't shape Arabic, so PDF exports use English labels. Excel exports carry both languages. To get fully Arabic PDFs, register an Arabic TTF (e.g. Cairo) with pdfkit and add a bidi shaping pass.

---

## 🌍 Bilingual & theming

Both were built in from the first screen, not bolted on:

- **Language** — `ar` / `en` dictionaries with dotted keys and `{{interpolation}}`. `document.dir` flips between RTL and LTR; Tailwind logical properties (`ms-`, `ps-`, `start-`, `end-`) mirror the whole layout with no duplicate CSS. Arabic switches to the Cairo typeface. Fields holding Latin text (email, phone, password) stay LTR but right-align in Arabic, so they don't collide with trailing icons.
- **Theme** — light / dark / follow-system, applied **before first paint** so there's no flash of the wrong theme. Charts read their axis, grid and tooltip colours from the active theme rather than hard-coding light defaults.
- Both persist to `localStorage` **and** the user's profile, so they follow the account to any device.

---

## 📱 Responsive

Mobile-first — a cashier is on a phone behind the counter.

- Sidebar collapses to a slide-over drawer below `lg`
- Grid tables scroll horizontally with progressive column hiding (`hidden sm:` → `md` → `lg` → `xl`)
- Modals dock to the bottom on mobile, centre on desktop
- Touch targets ≥ 40px; `viewport-fit=cover` for notched devices

---

## ☁️ Deploying

See **[DEPLOY.md](DEPLOY.md)**. Both services deploy as **one Vercel project on one domain** (frontend at `/`, API at `/api`) via the root [`vercel.json`](vercel.json), with Neon for PostgreSQL — which means no CORS configuration at all.

---

## 🛠 Development

The override file is picked up automatically, so `docker compose up` gives hot reload on both services.

```bash
docker compose up                 # dev mode: hot reload both services
docker compose -f docker-compose.yml up --build   # production-like build
docker compose logs -f api        # follow API logs
docker compose down               # stop (data survives)
docker compose down -v            # stop AND wipe the database
```

> **Switching between the two modes needs `--build`.** They build different image targets — dev runs the Vite server, production serves static files from nginx. Without `--build`, Compose reuses whichever image is there and the web container exits with code 127 (`npm: not found`, because nginx has no Node).

### Database tasks

```bash
docker compose exec api npx prisma migrate deploy   # apply migrations
docker compose exec api npx prisma migrate reset --force  # wipe + reseed
docker compose exec api node prisma/seed.js         # seed (idempotent)
docker compose exec api npx prisma studio           # visual DB browser
```

`SEED_DAYS` controls how much history is generated (default 60). Use `SEED_DAYS=14` when seeding a remote database — each day costs several round trips.

---

## 📡 API reference

All routes are prefixed `/api`. Everything except `/auth/*` requires `Authorization: Bearer <token>`.
Send `X-Branch-Id: <uuid>` to scope a request to one branch (the owner may omit it to span all).

<details>
<summary><b>Auth</b></summary>

| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/login` | Sign in → tokens, user, permissions, branches |
| POST | `/auth/refresh` | Rotate tokens |
| POST | `/auth/logout` | Revoke refresh token |
| GET | `/auth/me` | Current session |
| PATCH | `/auth/me/preferences` | Language, theme, profile |
| POST | `/auth/forgot-password` | Email a single-use reset link |
| GET | `/auth/reset-password/:token` | Validate a link before showing the form |
| POST | `/auth/reset-password` | Set a new password |
</details>

<details>
<summary><b>Owner management</b></summary>

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/branches` | List / create |
| PATCH | `/branches/:id` | Update |
| PATCH | `/branches/:id/status` | Activate / deactivate ⚠️ |
| DELETE | `/branches/:id` | Delete or archive ⚠️ |
| GET/POST | `/barbers` | Roster / create |
| GET | `/barbers/:id` | Profile + rate history + period totals |
| PATCH | `/barbers/:id` | Update |
| PUT | `/barbers/:id/commission` | Change the rate ⚠️ |
| DELETE | `/barbers/:id` | Delete or deactivate ⚠️ |
| GET/POST | `/users` | Cashier accounts |
| PATCH | `/users/:id` | Update / suspend |
| DELETE | `/users/:id` | Delete or archive ⚠️ |
| GET/POST | `/services`, `/services/categories` | Service menu |

⚠️ = requires `X-Confirm-Action: true` or `confirm: true`, and writes to the audit log.
</details>

<details>
<summary><b>Billing & reporting</b></summary>

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/invoices` | List / create (commission computed per line) |
| GET | `/invoices/:id` | Detail |
| POST | `/invoices/:id/refund` | Refund ⚠️ |
| GET | `/reports/revenue` | Trend, net profit, average ticket |
| GET | `/reports/commissions` | Per barber: jobs, revenue, rate, owed |
| GET | `/reports/services` | What actually sells |
| GET | `/reports/branch-comparison` | Owner only |
| GET | `/reports/export/:type?format=pdf\|xlsx` | Export |
| GET | `/system/audit` | Audit log |
| GET/POST | `/system/expenses` | Running costs |
| GET | `/dashboard` | Role-shaped dashboard payload |
</details>

---

## 🧰 Stack

**Backend** — Node 20, Express 4, Prisma 5, PostgreSQL 16, JWT (access + rotating refresh, hashed at rest), bcrypt, Zod, Nodemailer, ExcelJS, PDFKit, Helmet, rate limiting.

**Frontend** — React 18, Vite 5, Tailwind CSS 3, React Router 6, Recharts, Axios (with silent token refresh), Lucide icons.

**Infra** — Docker Compose, multi-stage Dockerfiles (nginx serves the production frontend), named volume for persistence, healthchecks and ordered startup.

---

## 🔐 Production checklist

The defaults are tuned for a zero-friction demo. Before deploying for real:

1. Replace `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` with 32+ random bytes each
2. Change `POSTGRES_PASSWORD` and all seeded account passwords
3. Keep `.env` out of version control (it is git-ignored) and inject secrets through your platform
4. Set `NODE_ENV=production`. `CORS_ORIGIN` is only needed when the frontend is on a different domain than the API — same-origin deployments are detected automatically
5. Configure SMTP so password resets actually reach people
6. Put TLS in front of the stack and stop publishing the Postgres port
7. Don't run the seed — create your owner account directly (see DEPLOY.md)

---

## 📄 License

MIT
