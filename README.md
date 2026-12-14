# ReserveHub

**Smart College Resource Reservation and Approval Management System** — A full-stack MERN application for scheduling shared institutional resources (meeting rooms, conference rooms, study rooms for placement training, laboratories, seminar halls, auditoriums, classrooms, equipment, and multipurpose spaces), browsing daily and weekly availability, receiving smart alternative slot suggestions, and coordinating single-level administrator approvals.

> **Assessment Status:** **Complete & Verified (Phases 1–9.5 & 9.7)** — Feature development is complete and frozen. Built with React `19` + Vite `8` + Plain CSS (`client/`), Node.js + Express `5` (`server/`), and MongoDB + Mongoose (`User`, `Resource`, `Booking`), secured with `HS256` Bearer JWT auth, `helmet`, and `express-rate-limit`. Verified with **113/113 automated backend tests across 18 suites**, **`0` `oxlint` warnings/errors across `44` frontend files**, clean `vite build` (`2340` modules), **`0` production vulnerabilities** (`server/` & `client/`), and comprehensive isolated live browser E2E verification (`reservehub` dev database preserved). **Admin CSV export (Phase 9.6) and cloud deployment are not implemented.**

---

## Problem Statement

Colleges and academic institutions share limited rooms, labs, and equipment across faculty members, student clubs, and administrative teams. Manual tracking via spreadsheets, paper registers, or ad-hoc emails causes:

- Double-bookings and conflicting overlapping approvals
- Limited visibility into hourly slot availability and weekly utilization
- Unverified account access without distinguishing faculty from club leads
- Friction recovering when a preferred time window is already reserved

## Proposed Solution

ReserveHub centralizes campus resource scheduling and account verification behind three strict roles (`faculty`, `club_head`, and `admin`, with **no regular student access**):

- **Role-Based Account Approval:** Faculty and club heads register publicly with institutional metadata (`institutionalId`, `department`, and `clubName` for `club_head`) and wait in `pending` status until an administrator approves (`approved`) or rejects (`rejected`) the account. Administrators cannot register publicly and are provisioned via an idempotent CLI seeder (`npm run seed:admin`).
- **Controlled Multi-Hour Scheduling (`Asia/Kolkata`):** Approved faculty and club heads inspect live daily (`12` hourly slots, `08:00–20:00` IST) and 7-day Monday–Sunday weekly availability, reserve **`1` to `8` consecutive hours** on a single IST date with a mandatory booking `purpose`, and receive ranked **Smart Alternative Slot Suggestions** manually or automatically after an HTTP `409` conflict.
- **Direct Single-Level Admin Review:** Booking requests submit directly to the `admin` as `pending` (only `approved` bookings block slot availability). Administrators monitor analytics on the Admin Dashboard, review user accounts and resources, and approve or reject reservations atomically without concurrent double-bookings.

---

## Core & Advanced Features

### Core Features
- **Authentication & Role-Based Access Control:** `bcryptjs` (`10` salt rounds, `8` chars–`72` UTF-8 bytes), `HS256` Bearer JWT (`protect` & `authorizeRoles`), case-insensitive Bearer parsing, mandatory `exp` validation, session restoration via `GET /api/auth/me`, and frontend `GuestRoute` / `ProtectedRoute` / `RoleRoute` guards.
- **Admin User Verification (`/admin/users`):** Filter non-admin accounts by status/role, inspect read-only user details modal (`×` / `Escape` dismissal), and atomically approve or reject (`rejectionReason` optional) with `409` transition conflict guards.
- **Resource Catalog & Management (`/resources`, `/admin/resources`):** `9` resource categories (`meeting-room`, `conference-room`, `study-room` for placement training, `laboratory`, `seminar-hall`, `auditorium`, `classroom`, `equipment`, `other`) with local visual assets (`8` `.jpg` photos + `conference-room.svg` fallback), non-admin active-only DB visibility, category filtering, client search, and Admin create/edit/idempotent status toggle.
- **Multi-Slot Booking Lifecycle (`/resources/:id/book`, `/my-bookings`, `/admin/bookings`):** Select `1–8` consecutive available hourly slots within `08:00–20:00` IST, automatic calculation of `Start Time`, `End Time`, and `Total Duration`, inline non-consecutive & `>8h` guards, atomic Admin approval/rejection, owner-only future cancellation freeing covered slots, and MongoDB partial unique `slotStarts` multikey indexes + startup `backfillLegacyBookingSlotStarts()` for legacy single-hour records.
- **Security Hardening:** Auth rate limiters (`10` logins / `5` registrations per IP per `15` minutes with `429` JSON), `helmet()` headers with `X-Powered-By` disabled, strict query/body allowlisting, `express.json({ limit: '16kb' })` (`413` JSON error handler), and `CLIENT_URL` origin checks.

### Advanced Features
- **Admin Analytics Dashboard (`/admin/dashboard` & `GET /api/admin/analytics`):** Parallel MongoDB aggregations reporting total/active/inactive resources, total bookings and distribution across all `5` statuses (`pending`, `approved`, `rejected`, `cancelled`, `completed`), registered non-admin user counts, highlighted pending booking + user approval totals, and **Top 5 Most Booked Resources** horizontal bar chart clearly labeled as ranked by **approved booking requests (not booked hours)**. Includes loading, empty-data, and error + `Retry` states.
- **Weekly Resource Availability Calendar (`/resources/:id/book` Weekly View & `GET /api/resources/:id/availability/week`):** 7-day Monday–Sunday (`08:00–20:00` IST) availability matrix powered by a single weekly `approved`-bookings query, with `Previous Week` / `Today` / `Next Week` navigation, green (`Available`) / red (`Booked`) / grey (`Past / Unavailable`) legend, and one-click slot handoff into Daily View preserving typed booking purpose.
- **Smart Alternative Slot Suggestions (`GET /api/resources/:id/availability/suggestions` & Find Alternative Slots):**
  - Searches the requested IST date first, ranking matching `1–8` hour consecutive windows by smallest `|candidateStartHour - startHour|` (breaking equal ties toward earlier hours), then falls back across the next `7` calendar days up to `3` total suggestions.
  - Triggered manually via **Find Alternative Slots** or **automatically on HTTP `409` booking conflict** during submission (preserving attempted date, preferred start hour, duration, and booking `purpose` while refreshing live availability).
  - Revalidates real daily availability when clicking **Select** on a suggestion card (selecting all consecutive hours only if still available, never auto-submitting).

---

## Application Architecture Overview

ReserveHub uses a decoupled client–server MERN layout with full implementation details documented in [docs/architecture.md](docs/architecture.md):

- **Frontend (`client/`):** React `19` SPA bundled by Vite `8` (strict port `5173`), React Router `7` routes, custom Plain CSS design system (`variables.css`, `global.css`, co-located page/component stylesheets), `AuthProvider` context + Axios `apiClient` Bearer interceptor, and role-scoped dashboard/booking layouts. *(Category imagery lives in `client/src/assets/resources/`; no separate UI screenshot binaries are stored in the repository.)*
- **Backend (`server/`):** Express `5` REST API (`routes -> validators -> controllers -> services -> models`) with startup `Promise.all([User.init(), Resource.init(), Booking.init()])` and idempotent `backfillLegacyBookingSlotStarts()` executed before `app.listen`.

---

## Code0 Usage Summary & Verification Records

ReserveHub used the **CodeZero (`Code0`) VS Code extension** alongside independent Antigravity code inspection, automated tests (`node:test`), `oxlint`, and isolated live browser verification:

- **Summary Log & Verified Examples:** [docs/code0-experience.md](docs/code0-experience.md) documents workflow lessons and **4 independently verified examples** covering accepted security/concurrency/UI improvements and rejected false/breaking recommendations.
- **Independent Verification Reports:**
  - [docs/evidence/activity-01-review.md](docs/evidence/activity-01-review.md) — Phase 2 config & DB error propagation (`H3`, `M7`, `M8` accepted).
  - [docs/activity-02-review.md](docs/activity-02-review.md) — Schema revisions & `Resource.js` category message derivation (`M4` accepted).
  - [docs/evidence/activity-03-review.md](docs/evidence/activity-03-review.md) — Phase 3 auth conditional pass (`3` `authMiddleware.js` defense-in-depth fixes).
  - [docs/evidence/activity-04-review.md](docs/evidence/activity-04-review.md) — Phase 4 focused verification (`F1`–`F3` verified already implemented / false positives).
  - [docs/reviews/activity-05-review.md](docs/reviews/activity-05-review.md) — Phase 5 resource management (`0` Critical/High/Medium, `2` Low deferred/by-design).
  - [docs/reviews/activity-06-review.md](docs/reviews/activity-06-review.md) — Phase 6 booking review (`F5` pending partial unique index & `F6` startup index init fixed; `7` false positives).
  - [docs/reviews/activity-07-review.md](docs/reviews/activity-07-review.md) — Phase 7 frontend review (`F1` & `F2` accepted and fixed; `F4` documented).
  - [docs/reviews/activity-08-review.md](docs/reviews/activity-08-review.md) — Phase 8 security review (`3` rejected, `3` positive, `2` deferred) + post-review multi-slot/dashboard/modal verification.
  - [docs/reviews/activity-09-review.md](docs/reviews/activity-09-review.md) — Activity 9 independent verification of `9` intermediate Code0 findings (`0` confirmed bugs; rejected cookie-style CSV `window.location.href` incompatible with Bearer JWT) **and record of the inconclusive final Code0 review pass due to prolonged latency and repetitive generation** (superseded by Phase 9.7 independent regression testing).

---

## Known Limitations & Future Improvements

These architectural trade-offs and unimplemented items remain outside the assessment scope:

- **CSV Export & Cloud Deployment Not Implemented:** Phase 9.6 Admin CSV export was intentionally skipped and cloud deployment (`Phase 9/10` hosting) is not implemented.
- **Single-Instance Rate-Limit Store (`Activity 8 F2`):** `express-rate-limit` uses default in-memory `MemoryStore`, resetting on server restart and not shared across multi-instance deployments (`Redis` deferred).
- **JWT Storage in `localStorage` (`Activity 7 F4`):** Bearer tokens are stored in `localStorage` (`reservehub_token`) as an SPA assessment trade-off; production hardening should migrate to `HttpOnly` cookies with CSRF protection.
- **Standalone MongoDB Cross-Collection Window:** Standalone local MongoDB lacks multi-document replica-set transactions, leaving a narrow window between checking `resource.isActive` and approving a booking if deactivated concurrently.
- **Deferred Automatic Completion & Notifications:** Elapsed `approved` bookings are not automatically transitioned to `completed` via cron jobs, and email/push notifications are deferred.
- **Analytics Popularity Metric:** Top 5 resource popularity ranks by **count of approved booking requests**, not total booked hours (clearly labeled in the UI).
- **Dev-Only Dependency Advisories:** Production dependencies report **`0` vulnerabilities** (`npm audit --omit=dev` on both `server/` and `client/`).

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React `19` (`react` `^19.3.1`, `react-dom` `^19.3.1`), Vite (`^8.4.0`), Plain CSS (CSS variables, Flexbox, Grid), React Router (`^7.18.7`), Axios (`^1.22.0`), Lucide React (`^1.89.0`), `oxlint` (`^1.94.0`) |
| Backend | Node.js, Express.js `5` (ES Modules), `helmet` (`^9.0.0`), `express-rate-limit` (`^8.7.6`), `cors`, `dotenv` |
| Database | Local MongoDB with Mongoose (`^9.13.3`) |
| Authentication | `bcryptjs` (`^3.0.3`), `jsonwebtoken` (`^9.0.3`, `HS256` Bearer JWT) |
| Testing | Node.js built-in test runner (`node:test`), `node:assert/strict`, native `fetch`, Playwright/webview browser E2E |

---

## User Roles & Permissions Summary

| Capability | `faculty` (Approved) | `club_head` (Approved) | `admin` |
| --- | --- | --- | --- |
| Public registration (`pending` initial status) | Yes | Yes (`clubName` required) | No (CLI `seed:admin` only) |
| Login (`POST /api/auth/login`) & profile (`/api/auth/me`) | Yes (if `approved`) | Yes (if `approved`) | Yes |
| Browse active resources & check Daily/Weekly/Suggestion availability | Yes | Yes | Yes (active & inactive listing) |
| Submit `1–8`h booking requests (`pending`) & cancel own future bookings | Yes | Yes | Submit: No (`403`); Cancel own: Yes |
| Admin Analytics, User Approvals, Resource CRUD & Booking Approve/Reject | No (`403`) | No (`403`) | Yes |

### Frontend Routes

| Route | Access | Page |
| --- | --- | --- |
| `/` | Public | `LandingPage` |
| `/login`, `/register` | `GuestRoute` | `LoginPage`, `RegisterPage` |
| `/dashboard` | `faculty`, `club_head` | `UserDashboardPage` (stats directly above `Recent Bookings`, `Browse Resources` empty-state CTA) |
| `/resources` | `faculty`, `club_head` | `ResourcesPage` |
| `/resources/:id/book` | `faculty`, `club_head` | `ResourceBookingPage` (Daily View, Weekly Calendar View, `1–8`h consecutive booking, Find Alternative Slots) |
| `/my-bookings` | `faculty`, `club_head` | `MyBookingsPage` |
| `/admin/dashboard` | `admin` | `AdminDashboardPage` (Analytics KPIs, Status Distribution, Top 5 Resources, Quick Actions, Pending Queues) |
| `/admin/users`, `/admin/resources`, `/admin/bookings` | `admin` | `AdminUsersPage`, `AdminResourcesPage`, `AdminBookingsPage` |
| `*` | Public | `NotFoundPage` |

---

## Project Structure

```text
reservehub/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── assets/resources/   # Category resource images (8 .jpg photos + conference-room.svg)
│   │   ├── components/
│   │   │   ├── common/         # AlertBanner, ConfirmDialog, EmptyState, LoadingSpinner, StatCard, StatusBadge, Common.css
│   │   │   ├── illustrations/  # AuthWaves.jsx, HeroCalendarIllustration.jsx
│   │   │   ├── layout/         # Navbar.jsx/.css, Sidebar.jsx/.css
│   │   │   ├── resources/      # ResourceCard.jsx, ResourceFormModal.jsx
│   │   │   └── routing/        # GuestRoute.jsx, ProtectedRoute.jsx, RoleRoute.jsx
│   │   ├── context/            # authContext.js, AuthProvider.jsx
│   │   ├── hooks/              # useAuth.js
│   │   ├── layouts/            # AuthLayout.jsx/.css, DashboardLayout.jsx/.css
│   │   ├── pages/              # 12 route pages + AuthPages, BookingPage, Dashboard, LandingPage, Resources, TablePages, AdminPages CSS
│   │   ├── services/           # apiClient.js, authService.js, adminUserService.js, adminAnalyticsService.js, resourceService.js, bookingService.js
│   │   ├── styles/             # variables.css, global.css
│   │   ├── utils/              # dateTime.js (Asia/Kolkata IST), errorUtils.js, resourceMeta.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json
│   └── vite.config.js
├── server/                     # Node.js + Express backend
│   ├── config/
│   │   ├── db.js               # Mongoose connectDB() with error propagation
│   │   └── env.js              # Centralized dotenv loading & env/JWT validation
│   ├── controllers/
│   │   ├── adminAnalyticsController.js  # Admin analytics aggregation handler
│   │   ├── adminUserController.js       # Admin user approval handlers
│   │   ├── authController.js            # Auth handlers (register, login, getMe)
│   │   ├── bookingController.js         # Daily/weekly/suggestions availability & booking handlers
│   │   └── resourceController.js        # Resource CRUD & status handlers
│   ├── middleware/
│   │   ├── authMiddleware.js       # protect & authorizeRoles middleware
│   │   ├── errorMiddleware.js      # notFound (404), 413 JSON & errorHandler
│   │   └── rateLimitMiddleware.js  # Login (10/15m) & register (5/15m) limiters
│   ├── models/
│   │   ├── Booking.js          # Booking schema, BOOKING_STATUSES & partial unique indexes
│   │   ├── Resource.js         # Resource Mongoose schema, RESOURCE_CATEGORIES & index
│   │   └── User.js             # User Mongoose schema & indexes
│   ├── routes/
│   │   ├── adminAnalyticsRoutes.js  # /api/admin/analytics route
│   │   ├── adminUserRoutes.js       # /api/admin/users routes
│   │   ├── authRoutes.js            # /api/auth routes (with configurable limiters)
│   │   ├── bookingRoutes.js         # /api/bookings routes
│   │   └── resourceRoutes.js        # /api/resources, daily/weekly/suggestions availability routes
│   ├── scripts/
│   │   ├── seed.js             # Idempotent 15-resource seeder
│   │   └── seedAdmin.js        # Idempotent initial admin provisioning CLI
│   ├── services/
│   │   ├── adminAnalyticsService.js # Parallel MongoDB analytics aggregations
│   │   ├── adminUserService.js      # Atomic user approval/rejection & formatting
│   │   ├── authService.js           # Auth business logic, hashing, HS256 JWT, sanitization
│   │   ├── bookingService.js        # Slot availability, weekly calendar, suggestions, booking lifecycle & legacy backfill
│   │   └── resourceService.js       # Resource queries, visibility scoping & atomic updates
│   ├── tests/                  # Automated backend tests (node:test — 18 suites)
│   │   ├── admin.analytics.test.js
│   │   ├── admin.users.test.js
│   │   ├── api.test.js
│   │   ├── auth.login.test.js
│   │   ├── auth.me.test.js
│   │   ├── auth.middleware.test.js
│   │   ├── auth.register.test.js
│   │   ├── availability.suggestions.test.js
│   │   ├── availability.week.test.js
│   │   ├── booking.model.test.js
│   │   ├── bookings.test.js
│   │   ├── db.integration.test.js
│   │   ├── env.test.js
│   │   ├── resource.model.test.js
│   │   ├── resources.test.js
│   │   ├── security.test.js    # Rate limits (429), Helmet headers, 413 payload checks
│   │   ├── seedAdmin.test.js
│   │   └── user.model.test.js
│   ├── utils/
│   │   ├── AppError.js         # Operational error class
│   │   └── slotTime.js         # Asia/Kolkata IST slots, 8h policy & Monday–Sunday week helpers
│   ├── validators/
│   │   ├── adminUserValidator.js   # Admin user query, param & body validation
│   │   ├── authValidator.js        # Input validation for register & login
│   │   ├── bookingValidator.js     # Daily/weekly/suggestions & booking validation
│   │   └── resourceValidator.js    # Resource param, query & payload validation
│   ├── app.js                  # Express app setup
│   ├── server.js               # DB connection, index init, legacy slotStarts backfill & startup
│   ├── .env.example
│   ├── package-lock.json
│   └── package.json
├── docs/
│   ├── evidence/
│   │   ├── activity-01-review.md
│   │   ├── activity-03-review.md
│   │   └── activity-04-review.md
│   ├── reviews/
│   │   ├── activity-05-review.md
│   │   ├── activity-06-review.md
│   │   ├── activity-07-review.md
│   │   ├── activity-08-review.md
│   │   └── activity-09-review.md   # Activity 9 independent verification & final review latency record
│   ├── activity-02-review.md
│   ├── architecture.md
│   └── code0-experience.md
├── .gitignore
└── README.md
```

## Prerequisites

- **Node.js** (`22.12+` within the Node 22 release line, or **Node.js 24 LTS**, compatible with the installed Vite version)
- **npm** (v9+ recommended)
- **MongoDB** (local Community Server running on `127.0.0.1:27017` — required for backend startup, seeding, and integration tests)

## Installation & Running Instructions

### 1. Clone the repository

```bash
git clone https://github.com/Manasvi0904/ReserveHub.git
cd ReserveHub
```

### 2. Configure environment variables

Copy the example environment files into local `.env` files (`.env` files are ignored by Git):

**macOS / Linux / Git Bash:**

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

**Windows Command Prompt (CMD):**

```cmd
copy server\.env.example server\.env
copy client\.env.example client\.env
```

Default values in `server/.env`:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/reservehub
CLIENT_URL=http://localhost:5173
JWT_SECRET=replace-with-secure-random-secret-at-least-32-bytes
JWT_EXPIRES_IN=1d
```

- `MONGO_URI` is required and must be non-empty.
- `PORT` must be an integer from `1` to `65535` (defaults to `5000` if omitted).
- `NODE_ENV` defaults to `development`.
- `CLIENT_URL` defaults to `http://localhost:5173` in non-production, **must be explicitly configured when `NODE_ENV=production`**, and must be a valid HTTP/HTTPS origin without wildcards, paths, queries, or credentials.
- `JWT_SECRET` is **required in all environments** and must be at least **32 UTF-8 bytes**. Generate a strong local secret with:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `JWT_EXPIRES_IN` defaults to `1d` and accepts positive duration strings (`15m`, `1h`, `1d`) or positive numeric seconds (`3600`, automatically converted to `Number` seconds).

Default value in `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

### 3. Install dependencies

Use `npm ci` for reproducible dependency installation from the `package-lock.json` files:

```bash
# Install backend dependencies
cd server
npm ci

# Install frontend dependencies
cd ../client
npm ci
```

*(Note: On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`.)*

### 4. Seed sample resources (development)

Ensure local MongoDB is running, then run the idempotent resource seed script from `server/`:

```bash
cd server
npm run seed
```

- Seeds **15 sample resources** (`14` active across all 9 categories—including `Quiet Study Room` and `Group Study Room` for placement training—and `1` inactive `Maintenance Room`) matched by `(name, category)`.
- Verified idempotent on repeated execution (`0 inserted, 15 skipped`) without duplicating sample records or modifying existing user-created resources.
- Refuses to execute when `NODE_ENV=production`.

### 5. Provision the initial admin account (Windows CMD)

Admin accounts cannot be created via public registration. Provision the initial administrator from **Windows Command Prompt (`cmd.exe`)** using temporary environment variables (never commit real credentials or keep `ADMIN_PASSWORD` in `.env`):

```cmd
cd /d server
set ADMIN_NAME=ReserveHub Admin
set ADMIN_EMAIL=admin@college.edu
set ADMIN_PASSWORD=<strong-password-8-to-72-utf8-bytes>
npm.cmd run seed:admin
set ADMIN_NAME=
set ADMIN_EMAIL=
set ADMIN_PASSWORD=
```

- Hashes `ADMIN_PASSWORD` using `bcryptjs` (`10` salt rounds) and creates an `admin` account with `approvalStatus: 'approved'`.
- Skips cleanly if an approved admin with the same email already exists; refuses (`exit 1`) to promote non-admins or reactivate non-approved admins.

### 6. Run and verify the applications

Start the backend server (from `server/`):

```bash
npm run dev
# Or without file watching:
npm start
```

Verify the health endpoint:

```bash
curl http://localhost:5000/api/health
```

Expected HTTP `200` response when MongoDB is connected:

```json
{
  "success": true,
  "status": "ok",
  "message": "ReserveHub API is running",
  "database": "connected",
  "uptime": 3.1,
  "timestamp": "2026-12-09T15:46:27.235Z"
}
```

Start the frontend development server (from `client/`):

```bash
npm run dev
```

Open `http://localhost:5173` in your browser to use the full ReserveHub application.

Verify frontend linting and production build (from `client/`):

```bash
npm run lint    # oxlint: 0 warnings, 0 errors (44 files)
npm run build   # vite build -> dist/
```

For Windows PowerShell where `npm.ps1` may be restricted, run:

```powershell
Set-Location server; npm.cmd run dev
Set-Location client; npm.cmd run dev
```

---

## Authentication API Reference (Phase 3)

### 1. Register (`POST /api/auth/register`)

Permits public registration only for `faculty` and `club_head`. Always sets `approvalStatus: 'pending'` on the server and does not issue a JWT.

**Request (`faculty`):**

```json
{
  "name": "Dr. Priya Nair",
  "email": "priya.nair@college.edu",
  "password": "<strong-password>",
  "role": "faculty",
  "institutionalId": "FAC-1042",
  "department": "Computer Science"
}
```

**Request (`club_head`):**

```json
{
  "name": "Rohan Mehta",
  "email": "rohan.mehta@college.edu",
  "password": "<strong-password>",
  "role": "club_head",
  "institutionalId": "CLB-208",
  "department": "Electronics",
  "clubName": "Robotics Club"
}
```

**Expected Status Codes:**
- `201 Created`: Account created with `approvalStatus: "pending"`.
- `400 Bad Request`: Missing/invalid fields, weak or `> 72`-byte password, non-string types, or unsupported role (e.g., `student`, `user`).
- `403 Forbidden`: Public `admin` registration attempt or client-supplied administrative fields (`approvalStatus`, `reviewedBy`, `reviewedAt`, `rejectionReason`).
- `409 Conflict`: Email already registered.

### 2. Login (`POST /api/auth/login`)

Authenticates credentials and issues an `HS256` JWT only if `approvalStatus === 'approved'`.

**Request:**

```json
{
  "email": "priya.nair@college.edu",
  "password": "<strong-password>"
}
```

**Expected Status Codes:**
- `200 OK`: Returns `{ success: true, message: "Login successful", token: "<jwt>", user: { ... } }` (without `password`).
- `400 Bad Request`: Missing, malformed, or non-string `email`/`password`.
- `401 Unauthorized`: Generic `"Invalid email or password"` for unknown email or wrong password.
- `403 Forbidden`: Account `approvalStatus` is `'pending'` or `'rejected'` (checked after credential verification).

### 3. Get Current User (`GET /api/auth/me`)

Returns the authenticated user's sanitized profile.

**Headers:**

```http
Authorization: Bearer <jwt>
```

**Expected Status Codes:**
- `200 OK`: Returns `{ success: true, user: { ... } }` without `password`, `_id`, or `__v`.
- `401 Unauthorized`: Missing/malformed `Authorization` header (scheme check is case-insensitive), expired/invalid token, missing `exp` claim, or deleted user.
- `403 Forbidden`: User's current database `approvalStatus` is not `'approved'`.

---

## Admin User Approval Management API Reference (Phase 4)

All endpoints require `Authorization: Bearer <admin-jwt>` (`protect` + `authorizeRoles('admin')`) and manage only `faculty` and `club_head` accounts (`admin` accounts are excluded from listing and return `403 Forbidden` on detail/approval endpoints).

| Method & Path | Purpose | Expected Status Codes |
| --- | --- | --- |
| `GET /api/admin/users` | List `faculty` and `club_head` accounts (optional `?approvalStatus=pending\|approved\|rejected` & `?role=faculty\|club_head`) | `200`, `400`, `401`, `403` |
| `GET /api/admin/users/:id` | Retrieve individual `faculty` or `club_head` details | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/admin/users/:id/approve` | Atomically approve a `pending` account (`reviewedBy`, `reviewedAt`) | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/admin/users/:id/reject` | Atomically reject a `pending` account (optional `rejectionReason`, `1–500` chars) | `200`, `400`, `401`, `403`, `404`, `409` |

---

## Resource Management API Reference (Phase 5)

All endpoints require `Authorization: Bearer <jwt>` (`protect`). Read endpoints permit approved `admin`, `faculty`, and `club_head` accounts; write endpoints (`POST`, `PATCH /:id`, `PATCH /:id/status`) are restricted to `admin` (`authorizeRoles('admin')`). Permanent deletion is not implemented.

| Method & Path | Access | Purpose | Expected Status Codes |
| --- | --- | --- | --- |
| `GET /api/resources` | Approved `admin`, `faculty`, `club_head` | List resources (`?category=...`; admin-only `?isActive=true\|false`). Non-admins see active resources only; non-admin `isActive` query returns `403`. | `200`, `400`, `401`, `403` |
| `GET /api/resources/:id` | Approved `admin`, `faculty`, `club_head` | Retrieve single resource details (`404` for non-admins requesting an inactive resource). | `200`, `400`, `401`, `403`, `404` |
| `POST /api/resources` | `admin` only | Create a resource (`name`, `description`, `category`, integer `capacity >= 1`, optional boolean `isActive` defaulting to `true`). Duplicate names allowed. | `201`, `400`, `401`, `403` |
| `PATCH /api/resources/:id` | `admin` only | Partially update `name`, `description`, `category`, or `capacity` atomically (rejects empty `{}` and `isActive`). | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/resources/:id/status` | `admin` only | Atomically activate (`{ "isActive": true }`) or deactivate (`{ "isActive": false }`) a resource (idempotent `200`). | `200`, `400`, `401`, `403`, `404` |

**Request Examples (`admin`):**

```json
// POST /api/resources
{
  "name": "Placement Training Room",
  "description": "Dedicated placement aptitude and technical interview preparation room.",
  "category": "study-room",
  "capacity": 35
}
```

```json
// PATCH /api/resources/:id
{
  "capacity": 40,
  "description": "Updated placement training hall with projector and audio setup."
}
```

```json
// PATCH /api/resources/:id/status
{
  "isActive": false
}
```

**Input Validation & Visibility Rules:**
- Rejects duplicate query parameters (`?category=a&category=b`), array/object-shaped query params, unexpected query/body keys, invalid `ObjectId`s, floats/non-integer capacities, and non-boolean `isActive` values with `400 Bad Request`.
- Active-only visibility (`isActive: true`) is enforced directly in MongoDB queries for `faculty` and `club_head`.

---

## Booking Management, Analytics & Availability API Reference

All endpoints below require `Authorization: Bearer <jwt>` (`protect`). Slots follow exact-hour windows between **`08:00` and `20:00` (`Asia/Kolkata`, UTC+05:30)** (`12` daily 1-hour slots; bookings span **`1` to `8` consecutive hours** on the same IST date). `Booking` indexes—including `startTime` and `slotStarts` multikey partial unique indexes—are initialized alongside idempotent `backfillLegacyBookingSlotStarts()` before HTTP startup in `server.js`.

| Method & Path | Access | Purpose | Expected Status Codes |
| --- | --- | --- | --- |
| `GET /api/admin/analytics` | `admin` only | Return resource counts (`total`, `active`, `inactive`), booking counts (`total` + all `5` statuses), non-admin user counts (`total`, `pending`, `approved`, `rejected`), and Top 5 most booked resources by approved booking count. | `200`, `401`, `403` |
| `GET /api/resources/:id/availability?date=YYYY-MM-DD` | Approved `admin`, `faculty`, `club_head` | Return 12 daily `Asia/Kolkata` slots (`approved` bookings block `isAvailable` across every covered hour; `pending` bookings do not reserve slots). | `200`, `400`, `401`, `403`, `404` |
| `GET /api/resources/:id/availability/week?date=YYYY-MM-DD` | Approved `admin`, `faculty`, `club_head` | Return Monday–Sunday (`7` days × `12` IST slots) availability for the week containing `date`; rejects completely elapsed past weeks (`weekEnd < todayIst`) with `400`. | `200`, `400`, `401`, `403`, `404` |
| `GET /api/resources/:id/availability/suggestions?date=YYYY-MM-DD&startHour=14&durationHours=2` | Approved `admin`, `faculty`, `club_head` | Return up to `3` non-elapsed consecutive slot suggestions matching `durationHours` (`1–8`, `startHour + durationHours <= 20`) on `date` first, then the next `7` days. | `200`, `400`, `401`, `403`, `404` |
| `POST /api/bookings` | Approved `faculty`, `club_head` (`admin` -> `403`) | Submit a future `1–8` hour `pending` request within `08:00–20:00` IST (`resourceId`, `startTime`, `endTime`, `purpose`). Rejects overlapping same-user `pending` requests and `approved` conflicts (`409`). | `201`, `400`, `401`, `403`, `404`, `409` |
| `GET /api/bookings/my` | Approved `faculty`, `club_head`, `admin` | List caller's own bookings (optional `?status=...`). Never exposes passwords. | `200`, `400`, `401`, `403` |
| `GET /api/bookings` | `admin` only | List all bookings (optional `?status=...`, `?resourceId=...`, `?userId=...`). | `200`, `400`, `401`, `403` |
| `GET /api/bookings/:id` | `admin` or booking owner (`faculty`/`club_head`) | Retrieve single booking with sanitized user/resource details (`403` for non-owners). | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/bookings/:id/approve` | `admin` only | Atomically approve a `pending` future booking on an active resource (`adminNote` optional); concurrent conflicting approvals return `409`. | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/bookings/:id/reject` | `admin` only | Atomically reject a `pending` booking (`adminNote` optional). | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/bookings/:id/cancel` | Owner only (`faculty`, `club_head`, `admin`) | Cancel own future `pending` or `approved` booking (`403` for non-owners; frees covered slots immediately if previously `approved`). | `200`, `400`, `401`, `403`, `404`, `409` |

**Request Examples:**

```json
// POST /api/bookings
{
  "resourceId": "65f1a2b3c4d5e6f7a8b9c0d1",
  "startTime": "2026-12-20T09:00:00+05:30",
  "endTime": "2026-12-20T10:00:00+05:30",
  "purpose": "Placement Aptitude & Technical Mock Session"
}
```

```json
// PATCH /api/bookings/:id/approve (or /reject) — empty body {} or optional adminNote
{
  "adminNote": "Approved for departmental workshop."
}
```

---

## Automated & Manual Testing Summary

From `server/` (with local MongoDB running on `127.0.0.1:27017`):

```bash
cd server
npm test
```

- Uses `node --test --test-concurrency=1 tests/*.test.js` (`node:test`, `node:assert/strict`, native `fetch`).
- Integration tests target a dedicated **`reservehub_test`** database and drop it before/after running, leaving the `reservehub` development database untouched.
- **Latest Verified Automated Backend Test Run:** **113 passed, 0 failed, 0 skipped** across **18 suites** (`node --test --test-concurrency=1 tests/*.test.js` on `reservehub_test`, `31228.48ms`), covering models, env/DB startup, auth/RBAC, rate limits (`429`), Helmet/`16kb` payload (`413`), admin analytics, weekly availability, smart alternative slot suggestions, `8`-hour max duration policy, multi-hour overlap conflicts, and legacy `slotStarts` backfill compatibility.
- **Production Dependency Audits (`npm audit --omit=dev`):** **`0` vulnerabilities** in both `server/` and `client/`.
- **Frontend Verification (`client/`):** `npm run lint` (`oxlint`: **`0` warnings and `0` errors** across `44` files) and `npm run build` (`vite build`: `2340` modules transformed in `1.42s`) passed cleanly.
- **Final Live Browser E2E Verification (`reservehub_phase9_final_e2e`):** Passed across desktop (`1280x800`) and mobile (`390x844`) viewports with **`0` console errors** and **`0` unexpected `5xx` errors**, covering registration/approvals, resource CRUD/visibility, `1–8`h daily & weekly booking calendars, `8`-hour max block, double-booking `409` guard, live Admin Analytics updates, Smart Alternative Slot Suggestions + concurrent `409` conflict recovery, owner cancellation, and logout route guards (`reservehub` dev database confirmed intact: `7` users, `17` resources, `4` bookings).
- **Focused Feature & Earlier Verification Passes:** Phase 9 feature verification suites (`reservehub_phase9_ui_verify`, `reservehub_phase9_weekly_verify`, `reservehub_phase9_suggest_verify`), legacy-DB upgrade simulation (`reservehub_legacy_sim`), post-review manual fixes (`reservehub_review_verify`), Phase 8.6 smoke suite (`8/8`), Phase 7.9 E2E (`46/46`), and Phase 6 HTTP E2E (`16/16`) all passed cleanly.
- **Health Endpoint Check:** `GET /api/health` returned HTTP `200` (`status: "ok"`, `database: "connected"`).
