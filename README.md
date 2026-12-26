# ReserveHub

**ReserveHub** is a full-stack MERN **college resource reservation and approval management system** built for scheduling shared institutional resources (meeting rooms, conference rooms, study rooms for placement training, laboratories, seminar halls, auditoriums, classrooms, equipment, and multipurpose spaces), checking daily and weekly availability, receiving smart alternative slot suggestions, and coordinating single-level administrator approvals.

## Table of Contents

- [Problem Statement](#problem-statement)
- [Proposed Solution](#proposed-solution)
- [Implementation Status & Scope](#implementation-status--scope)
- [Core & Advanced Features](#core--advanced-features)
- [Application Architecture](#application-architecture)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Local Setup & Running Instructions](#local-setup--running-instructions)
- [How to Use ReserveHub](#how-to-use-reservehub)
- [User Roles & Frontend Routes](#user-roles--frontend-routes)
- [API Overview](#api-overview)
- [Testing & Verification Summary](#testing--verification-summary)
- [Code0 Development Experience](#code0-development-experience)
- [Known Limitations](#known-limitations)
- [Application Screenshots](#application-screenshots)

## Problem Statement

Colleges and academic institutions share limited rooms, labs, and equipment across faculty, student clubs, and administrative teams. Spreadsheets and manual registers create:

- Double-bookings and overlapping reservation conflicts
- Poor visibility into daily hourly availability and weekly schedules
- Unverified account registrations without distinguishing faculty from club leads
- Friction recovering when a preferred time window is already reserved

## Proposed Solution

ReserveHub centralizes account verification, resource visibility, and booking approvals behind three strict roles (`faculty`, `club_head`, and `admin`, with **no regular student access**):

- **Admin-Verified Registration:** Faculty and club heads register publicly (`institutionalId`, `department`, and `clubName` for `club_head`) in `pending` status until an administrator manually approves or rejects the account. Public `admin` signup is blocked; the initial admin is provisioned via an idempotent CLI script (`npm run seed:admin`).
- **Controlled Multi-Hour Scheduling (`Asia/Kolkata`):** Approved faculty and club heads view `12` hourly daily slots (`08:00–20:00` IST) and 7-day Monday–Sunday calendars, request **`1` to `8` consecutive hours** on a single IST date with a mandatory `purpose`, and receive ranked **Smart Alternative Slot Suggestions** manually or automatically on booking conflicts.
- **Single-Level Atomic Admin Review:** Requests submit directly to the `admin` as `pending` (`pending` requests do not reserve resources; only `approved` bookings block slots). Admins monitor live analytics, manage accounts and resources, and approve or reject bookings atomically with concurrency guards.

## Implementation Status & Scope

- **Implemented & Verified:** Complete React + Vite frontend (`client/`), Express 5 REST API (`server/`), MongoDB + Mongoose schemas (`User`, `Resource`, `Booking`, `Notification`), `HS256` JWT authentication & role guards, **Forgot Password & Reset Password** with SHA-256 `15`-minute single-use tokens, Nodemailer SMTP delivery, and atomic `tokenVersion` JWT invalidation, security hardening (`helmet`, `express-rate-limit`, `16kb` JSON limit), Admin User Verification, Resource Management, Consecutive Multi-Slot Booking (`1–8` hours), **Admin Analytics Dashboard**, **Weekly Availability Calendar**, **Smart Alternative Slot Suggestions** with conflict recovery, **Admin Booking CSV Export** (`GET /api/admin/bookings/export` with status/resource/IST date-range filtering, CWE-1236 formula neutralization, and authenticated Blob downloads), **Role-Based In-App Notifications** (`NotificationBell` center with `30`-second polling, unread counts, pagination, and mark-read actions across all `7` workflow events), **135 automated backend tests (`21` suites)**, clean lint/production build, both local Mailpit and live Gmail SMTP (`smtp.gmail.com:465`) verification, and isolated browser E2E verification.
- **Deferred / Not Implemented:** Live cloud deployment, dedicated domain-authenticated production transactional email relay (SPF/DKIM/DMARC), large-scale CSV cursor streaming/export indexes, automated `completed` status transitions/cron jobs, booking email/WebSocket push alerts, Redis rate-limit stores, and `HttpOnly` cookie auth migration.

## Core & Advanced Features

### Core Features
- **Authentication, Password Recovery & RBAC:** `bcryptjs` (`10` salt rounds, `8` chars–`72` UTF-8 bytes), `HS256` Bearer JWT (`exp` and `tokenVersion` validated), case-insensitive `Bearer` parsing, DB-backed `approvalStatus === 'approved'` checks, `GET /api/auth/me` session restoration, `GuestRoute` / `ProtectedRoute` / `RoleRoute` UI guards, and self-service **Forgot Password / Reset Password** (`15`-minute SHA-256 hashed single-use reset tokens, generic anti-enumeration responses, browser URL token scrubbing with `no-referrer` protection, and atomic `tokenVersion` invalidation of prior JWTs upon reset).
- **Admin User Approvals (`/admin/users`):** Filter managed `faculty` and `club_head` accounts, inspect read-only user detail modals (`×` / `Escape` dismissal), and atomically approve or reject accounts (`rejectionReason` optional) with `409` conflict protection.
- **Resource Management (`/resources`, `/admin/resources`):** Manage resources across `9` categories (`meeting-room`, `conference-room`, `study-room` for placement training, `laboratory`, `seminar-hall`, `auditorium`, `classroom`, `equipment`, `other`) with local visual assets (`8` `.jpg` images + `conference-room.svg` fallback), non-admin active-only DB visibility, category search/filtering, and Admin create/edit/idempotent status toggle *(permanent deletion is not implemented)*.
- **Multi-Slot Booking Lifecycle (`/resources/:id/book`, `/my-bookings`, `/admin/bookings`):** Select `1–8` consecutive open slots (`08:00–20:00` IST) with live range summaries, non-consecutive & `> 8h` inline validation, atomic Admin approval/rejection, owner cancellation freeing covered slots, and MongoDB partial unique multikey `slotStarts` indexes + startup legacy backfill.
- **API Hardening:** Auth rate limiters (`10` logins / `5` registrations / `5` forgot-password / `10` reset-password requests per IP per `15` min returning `429`), `helmet()`, `X-Powered-By` disabled, allowlisted query/body validation, `16kb` JSON payload limit (`413`), and strict `CLIENT_URL` origin checks.

### Advanced Features
- **Admin Analytics Dashboard (`/admin/dashboard` & `GET /api/admin/analytics`):** Parallel MongoDB aggregations for active/inactive resources, booking counts across all `5` statuses, non-admin user counts and pending totals, and **Top 5 Most Booked Resources** horizontal bars explicitly labeled by **approved booking requests (not booked hours)** with loading, empty, and retry states.
- **Weekly Resource Availability Calendar (`/resources/:id/book` Weekly View):** Monday–Sunday (`7` days × `12` IST slots) availability grid powered by a single weekly `approved`-bookings query, `Previous Week` / `Today` / `Next Week` controls, Available/Booked/Past color legend, and one-click handoff into Daily View preserving booking purpose.
- **Smart Alternative Slot Suggestions (`Find Alternative Slots`):** Ranks up to `3` open consecutive blocks matching exact requested duration (`1–8` hours) on the chosen date first (sorted by closest start hour, then earlier hour) and across the next `7` days. Triggers manually or **automatically on `HTTP 409` booking conflicts** while preserving attempted inputs and revalidating daily availability on click.
- **Admin Booking CSV Export (`/admin/bookings` & `GET /api/admin/bookings/export`):** Authenticated Axios Blob CSV export supporting `status`, `resourceId`, `userId`, and IST `startDate`/`endDate` filters independent of pagination, exporting `13` non-PII columns formatted in `Asia/Kolkata`, RFC 4180 escaping, CWE-1236 formula injection neutralization, CORS `Content-Disposition` filename exposure, loading state, and header-only empty CSV support.
- **Role-Based In-App Notifications (`NotificationBell` & `/api/notifications*`):** Authenticated header notification bell with unread count badge (`99+` cap), newest-first paginated dropdown (`8` items/page in UI), relative timestamps (`Just now`, `4m ago`, `2h ago`, `Yesterday`), mark-one and mark-all-as-read controls, and automatic **`30`-second background polling** with race protection. Delivers deduplicated post-commit notifications across `7` workflow events: **approved `admin` accounts** receive `account_registration`, `booking_requested`, and `booking_cancelled`, while **target requesters (`faculty` / `club_head`)** receive `account_approved`, `account_rejected`, `booking_approved`, and `booking_rejected`.

## Application Architecture

ReserveHub follows a layered MERN client–server architecture where a React + Vite SPA communicates over Axios (`Authorization: Bearer <jwt>`) with an Express 5 REST API organized cleanly into routes, auth/rate-limit middleware, validators, controllers, business-logic services, and Mongoose models backed by local MongoDB. Full architectural details, schemas, indexes, and security controls are documented in [docs/architecture.md](docs/architecture.md).

```mermaid
flowchart LR
    U["Faculty, Club Head & Admin Users"] --> FE["React + Vite Frontend (client/)"]
    FE -->|"Axios JSON + Bearer JWT"| SEC["Express 5 Security Layer (helmet, cors, 16kb JSON, auth rate limit)"]
    SEC --> RT["Express Routes (/api/auth, /api/admin/*, /api/resources, /api/bookings, /api/notifications)"]
    RT --> MW["Middleware & Validators (protect, authorizeRoles, allowlist checks)"]
    MW --> CT["Controllers (auth, adminUser, adminAnalytics, resource, booking, notification)"]
    CT --> SV["Business Services (hashing, recovery, approvals, analytics, availability, notifications)"]
    SV --> MD["Mongoose Models (User, Resource, Booking, Notification)"]
    SV -->|"Reset Links"| SMTP["Configurable SMTP (Nodemailer / Local Mailpit)"]
    MD --> DB1["MongoDB: users"]
    MD --> DB2["MongoDB: resources"]
    MD --> DB3["MongoDB: bookings"]
    MD --> DB4["MongoDB: notifications"]
```

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React `19` (`react` `^19.3.1`, `react-dom` `^19.3.1`), Vite (`^8.4.0`), Plain CSS (CSS variables, Flexbox, Grid), React Router (`^7.18.7`), Axios (`^1.22.0`), Lucide React (`^1.89.0`), `oxlint` (`^1.94.0`) |
| Backend | Node.js, Express `5` (`^5.3.0`, ES Modules), `nodemailer` (`^11.4.0`), `helmet` (`^9.0.0`), `express-rate-limit` (`^8.7.6`), `cors` (`^2.8.6`), `dotenv` (`^18.0.10`) |
| Database | Local MongoDB with Mongoose (`^9.13.3`) |
| Authentication | `bcryptjs` (`^3.0.3`), `jsonwebtoken` (`^9.0.3`, `HS256` Bearer JWT), Node `crypto` SHA-256 reset tokens |
| Testing | Node.js built-in test runner (`node:test`), `node:assert/strict`, native `fetch`, Playwright/Chrome browser E2E, Mailpit local SMTP sandbox |

## Project Structure

```text
reservehub/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── assets/resources/   # Category images (8 .jpg photos + conference-room.svg)
│   │   ├── components/         # common/, illustrations/, layout/, resources/, routing/
│   │   ├── context/            # authContext.js, AuthProvider.jsx
│   │   ├── hooks/              # useAuth.js
│   │   ├── layouts/            # AuthLayout.jsx/.css, DashboardLayout.jsx/.css
│   │   ├── pages/              # 14 route pages + co-located CSS files
│   │   ├── services/           # apiClient, auth, adminUser, adminAnalytics, resource, booking, notification
│   │   ├── styles/             # variables.css, global.css
│   │   ├── utils/              # dateTime.js (Asia/Kolkata IST), errorUtils.js, resourceMeta.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── .oxlintrc.json
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json
│   └── vite.config.js
├── server/                     # Node.js + Express backend
│   ├── config/                 # db.js, env.js
│   ├── controllers/            # adminAnalytics, adminUser, auth, booking, notification, resource
│   ├── middleware/             # authMiddleware.js, errorMiddleware.js, rateLimitMiddleware.js
│   ├── models/                 # Booking.js, Notification.js, Resource.js, User.js
│   ├── routes/                 # adminAnalytics, adminBooking, adminUser, auth, booking, notification, resource
│   ├── scripts/                # seed.js, seedAdmin.js
│   ├── services/               # adminAnalytics, adminUser, auth, booking, emailService, notification, resource
│   ├── tests/                  # 21 automated test suites (*.test.js)
│   ├── utils/                  # AppError.js, csvExport.js, slotTime.js
│   ├── validators/             # adminUser, auth, booking, notification, resource validators
│   ├── app.js
│   ├── server.js
│   ├── .env.example
│   ├── package-lock.json
│   └── package.json
├── docs/
│   ├── api-reference.md        # Detailed REST API endpoints, validation & examples
│   ├── architecture.md         # System design, schemas, security & workflows
│   ├── code0-experience.md     # Code0 usage log & verified examples
│   ├── local-smtp-mailpit.md   # Windows Mailpit local SMTP testing setup guide
│   ├── activity-02-review.md   # Activity 2 schema revision verification
│   ├── evidence/               # Activity 1, 3 & 4 review evidence
│   ├── reviews/                # Activity 5–12 verification & hardening records
│   └── screenshots/            # 18 verified 2880×1800 desktop screenshots (01–18)
├── .gitignore
└── README.md
```

## Local Setup & Running Instructions

### Prerequisites
- **Node.js:** `22.12+` (within the Node 22 release line) or **Node.js 24 LTS** (required by Vite `8`)
- **npm:** `v9+` recommended
- **MongoDB:** Local Community Server running on `127.0.0.1:27017`

*(Note: On Windows PowerShell, use `npm.cmd` instead of `npm` if script execution policy blocks `npm.ps1`.)*

### 1. Clone and Configure Environment Variables

```bash
git clone https://github.com/Manasvi0904/ReserveHub.git
cd ReserveHub
```

Copy both templates into `.env` files (`.env` files are excluded by `.gitignore`):

- **macOS / Linux / Git Bash:**
  ```bash
  cp server/.env.example server/.env
  cp client/.env.example client/.env
  ```
- **Windows Command Prompt (`cmd.exe`):**
  ```cmd
  copy server\.env.example server\.env
  copy client\.env.example client\.env
  ```

Generate a strong `JWT_SECRET` (at least `32` UTF-8 bytes) and update `server/.env`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- **`server/.env`:** Set `NODE_ENV=development`, `PORT=5000`, `MONGO_URI=mongodb://127.0.0.1:27017/reservehub`, `CLIENT_URL=http://localhost:5173` *(explicit origin required when `NODE_ENV=production`; no wildcards)*, `JWT_SECRET=<your-secret>`, and `JWT_EXPIRES_IN=1d`. For local password recovery email testing on Windows using **Mailpit** (**recommended zero-credential local option for evaluators**, requiring no Docker or Mailtrap credentials), set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, and `SMTP_FROM=ReserveHub <no-reply@reservehub.local>`. Optional live **Gmail SMTP** (`smtp.gmail.com:465` with `SMTP_SECURE=true` and an App Password) is also documented in [docs/local-smtp-mailpit.md](docs/local-smtp-mailpit.md).
- **`client/.env`:** Set `VITE_API_URL=http://localhost:5000/api`.

### 2. Install Dependencies

From the `ReserveHub` repository root:

```bash
cd server
npm ci
cd ../client
npm ci
cd ..
```

### 3. Seed Sample Resources (Development Database)

Ensure local MongoDB is running, then seed **15 sample resources** (`14` active across all `9` categories plus `1` inactive `Maintenance Room`; idempotent and refuses `NODE_ENV=production`) from the repository root:

```bash
cd server
npm run seed
cd ..
```

### 4. Provision Initial Admin Account (Cross-Platform)

Admin accounts cannot register publicly. [server/scripts/seedAdmin.js](server/scripts/seedAdmin.js) reads `ADMIN_NAME` (`2–100` chars), `ADMIN_EMAIL` (valid email), and `ADMIN_PASSWORD` (`8` chars to `72` UTF-8 bytes) from temporary process environment variables—never store permanent admin credentials in `.env` or Git, and clear temporary shell variables immediately afterward.

- **Windows Command Prompt (`cmd.exe`):**
  ```cmd
  cd server
  set "ADMIN_NAME=ReserveHub Admin"
  set "ADMIN_EMAIL=admin@college.edu"
  set "ADMIN_PASSWORD=<strong-password-8-to-72-utf8-bytes>"
  npm.cmd run seed:admin
  set "ADMIN_NAME="
  set "ADMIN_EMAIL="
  set "ADMIN_PASSWORD="
  cd ..
  ```
- **Windows PowerShell:**
  ```powershell
  cd server
  $env:ADMIN_NAME = "ReserveHub Admin"
  $env:ADMIN_EMAIL = "admin@college.edu"
  $env:ADMIN_PASSWORD = "<strong-password-8-to-72-utf8-bytes>"
  npm.cmd run seed:admin
  Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
  cd ..
  ```
- **macOS / Linux (Bash / Zsh):**
  ```bash
  cd server
  ADMIN_NAME="ReserveHub Admin" \
  ADMIN_EMAIL="admin@college.edu" \
  ADMIN_PASSWORD="<strong-password-8-to-72-utf8-bytes>" \
  npm run seed:admin
  cd ..
  ```
  *(Prefixing env vars on a single command scopes them only to `seed:admin`; if exported separately, run `unset ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD` afterward.)*

### 5. Run Backend and Frontend in Separate Terminals

Open **two separate terminals** from the `ReserveHub` repository root:

- **Terminal 1 — Backend API (`http://localhost:5000`):**
  ```bash
  cd server
  npm run dev
  ```
  Verify database readiness at `http://localhost:5000/api/health` (`200 OK`, `"database": "connected"`).
- **Terminal 2 — Frontend App (`http://localhost:5173`):**
  ```bash
  cd client
  npm run dev
  ```
  Open `http://localhost:5173` in your browser.

## How to Use ReserveHub

1. **Register an Account (`/register`):** Choose **Faculty** or **Club Head**, enter institutional details (`clubName` required for club heads), and submit. New accounts remain `pending`.
2. **Approve the Account (`/admin/users`):** Log in as an administrator, open **Users**, review pending registrations, and click **Approve** (or **Reject** with an optional reason).
3. **Browse Active Resources (`/resources`):** Log in with an approved `faculty` or `club_head` account and filter active campus resources by category or keyword.
4. **Verify Availability (`/resources/:id/book`):** Switch between **Daily** (`12` IST hourly slots) and **Weekly** (Monday–Sunday) views; only `approved` bookings block slots (`pending` requests leave slots open). Use **Find Alternative Slots** if your preferred hours are taken.
5. **Submit a Booking Request:** Select `1–8` consecutive open slots, enter a booking `purpose`, and submit directly to the administrator.
6. **Review & Manage Bookings (`/admin/bookings` & `/my-bookings`):** Administrators filter bookings by status, resource, and IST date range (`From` / `To`), atomically approve or reject pending requests (`409` prevents conflicting double-bookings), or click **Export CSV** to download matching records; requesters track statuses/admin notes and cancel future `pending` or `approved` bookings under **My Bookings**.
7. **Track In-App Notifications (Header Bell Menu):** Authenticated `admin`, `faculty`, and `club_head` users monitor live unread badge counts refreshed every `30` seconds via the header bell icon, page through newest-first notifications, and mark individual alerts or all unread items as read (`Mark all read`).

## User Roles & Frontend Routes

| Capability | `faculty` (Approved) | `club_head` (Approved) | `admin` |
| --- | --- | --- | --- |
| Public registration (`pending` initial status) | Yes | Yes (`clubName` required) | No (CLI `seed:admin` only) |
| Login & profile (`/api/auth/me`) | Yes (if `approved`) | Yes (if `approved`) | Yes |
| Browse active resources & check Daily/Weekly/Suggestion availability | Yes | Yes | Yes (includes inactive) |
| Submit `1–8`h booking requests (`pending`) & cancel own future bookings | Yes | Yes | Submit: No (`403`); Cancel own: Yes |
| Admin Analytics, User Approvals, Resource Management & Booking Review | No (`403`) | No (`403`) | Yes |

- **Public & Auth Routes:** `/` (`LandingPage`), `/login` (`LoginPage`), `/register` (`RegisterPage`), `/forgot-password` (`ForgotPasswordPage`), `/reset-password` (`ResetPasswordPage`), `*` (`NotFoundPage`).
- **Faculty & Club Head Routes:** `/dashboard`, `/resources`, `/resources/:id/book`, `/my-bookings`.
- **Admin Routes:** `/admin/dashboard`, `/admin/users`, `/admin/resources`, `/admin/bookings`.

## API Overview

Full request payloads, validation constraints, and status codes are documented in [docs/api-reference.md](docs/api-reference.md).

- **Health (`GET /api/health`):** Public database readiness check (`200` / `503`).
- **Authentication & Recovery (`/api/auth`):** `POST /register`, `POST /login`, `POST /forgot-password`, `POST /reset-password` (all independently rate-limited returning `429`), and `GET /me`.
- **Admin User Management (`/api/admin/users`):** List/inspect `faculty` & `club_head` accounts and atomically `approve` / `reject`.
- **Admin Analytics (`/api/admin/analytics`):** `GET /` returning resource, booking-status, non-admin user, and top-5 approved resource statistics.
- **Admin Booking CSV Export (`/api/admin/bookings/export`):** Admin-only CSV download supporting `status`, `resourceId`, `userId`, `startDate`, and `endDate` filters.
- **Resource Management (`/api/resources`):** List/inspect resources, Admin create/update/status toggle, plus `/availability`, `/availability/week`, and `/availability/suggestions`.
- **Booking Lifecycle (`/api/bookings`):** Submit `pending` `1–8`h requests, view personal/all bookings (`status`, `resourceId`, `userId`, `startDate`, `endDate`), Admin `approve` / `reject`, and owner `cancel`.
- **In-App Notifications (`/api/notifications`):** Protected for approved `admin`, `faculty`, and `club_head` recipients (`401`/`403` otherwise): `GET /` (paginated newest-first with `?page`, `?limit` <= `50`, `?unreadOnly`), `GET /unread-count`, `PATCH /:id/read` (ownership-verified), and `PATCH /read-all` (`updateMany` + live `unreadCount`).

## Testing & Verification Summary

- **Backend Automated Suite (`cd server && npm test`):** **135 passed, 0 failed, 0 skipped** across **21 suites** running against an isolated `reservehub_test` database (`reservehub` dev data preserved).
- **Frontend Static Checks (`cd client`):** `npm run lint` (`oxlint`: **0 warnings and 0 errors** across **48** files) and `npm run build` (`vite build` succeeded cleanly across `2345` modules).
- **Dependency Security Audit (`npm audit --omit=dev`):** **0 production vulnerabilities** in both `server/` and `client/`.
- **End-to-End Verification:** Isolated browser E2E verification passed across registration, approvals, **Forgot Password & Reset Password** (verified with both local **Mailpit** sandbox delivery and live **Gmail SMTP** `smtp.gmail.com:465` TLS/App Password authentication, including confirmed Gmail inbox email reception, reset link password change, URL token scrubbing, old password rejection `401`, single-use & expiry enforcement, and JWT `tokenVersion` invalidation), **Admin Booking CSV Export** (unfiltered/filtered CSV downloads, `13` IST columns, CWE-1236 formula neutralization, empty header-only CSV, and responsive layout), **Role-Based In-App Notifications** (`12/12` checks across registration, booking request/decision/cancellation notifications, `30`-second polling, pagination, mark-one/mark-all, loading/empty/error states, race protection, logout timer cleanup, account switching, and responsive layout), resource management, daily/weekly calendars, `8`-hour policy enforcement, conflict prevention (`409`), admin analytics, slot suggestions + recovery, owner cancellation, and logout route guards; `GET /api/health` verified `200 OK`.

## Code0 Development Experience

I used the **CodeZero (`Code0`) VS Code extension** as a read-only external code reviewer across development, while handling feature implementation, line-by-line source verification, automated testing (`node:test`, `oxlint`, `vite build`), and live E2E checks through Antigravity. The five entries below are **selected representative examples from twelve development review activities** (numbered sequentially `Activity 1`–`Activity 5` for readability, while the underlying evidence files preserve their original development-stage numbering; see [docs/code0-experience.md](docs/code0-experience.md) and logs [Review 01](docs/evidence/activity-01-review.md)–[Review 12](docs/reviews/activity-12-review.md)):

1. **Activity 1 — Authentication & Authorization Hardening ([Review 03](docs/evidence/activity-03-review.md)):** During Phase 3 JWT/RBAC review, Code0 issued a conditional pass highlighting missing JWT `exp` enforcement, case-sensitive `Bearer` parsing, and missing `approvalStatus === 'approved'` re-checks inside `authorizeRoles`. Because its pass was repetitive and left several auth files unreviewed, I used Antigravity to audit the remaining auth modules, implement all three defense-in-depth guards in `authMiddleware.js`, and verify `69/69` backend tests (`11` suites). *(Brute-force rate limiting and password-change revocation were later completed in Phase 8 and Enhancement Phase 1.)*
2. **Activity 2 — Booking Concurrency & Index Initialization ([Review 06](docs/reviews/activity-06-review.md)):** During Phase 6 review, Code0 raised `11` findings claiming missing route guards, missing partial unique indexes, and missing ownership checks. Direct source and `db.integration.test.js` inspection disproved `7` false positives and kept `2` intentional design rules (`F8b`, `F9`), while confirming `2` real gaps (`F5`, `F6`): same-user concurrent duplicate `pending` submissions and unawaited Mongoose index creation before `app.listen`. I added `{ userId: 1, resourceId: 1, startTime: 1 }` partial unique pending protection plus `Promise.all([User.init(), Resource.init(), Booking.init()])`, verifying `94/94` tests (`14` suites) and `16/16` live HTTP E2E scenarios.
3. **Activity 3 — Frontend UI Robustness & Filter Recovery ([Review 07](docs/reviews/activity-07-review.md)):** Reviewing the React SPA, Code0 reported `1` Medium and `4` Low findings. Source inspection accepted `F1` (replacing clickable `Book Now` links on inactive `ResourceCard`s with disabled `Unavailable` buttons) and `F2` (adding a non-blocking warning banner with `Retry` in `AdminBookingsPage.jsx`), rejected `F3` and `F5` as redundant against backend ownership/form checks, and deferred `F4` (`localStorage` JWT trade-off). Verified via browser scenarios (`46/46`), `oxlint`, and `vite build`.
4. **Activity 4 — Security Hardening Verification ([Review 08](docs/reviews/activity-08-review.md)):** After adding `express-rate-limit`, `helmet`, and `16kb` payload limits, Code0 reported `0` Critical/High, `2` Medium, and `6` Low findings. Inspecting `helmet/index.mjs`, `authRoutes.js`, and `errorUtils.js` confirmed `3` positive checks (`F6`–`F8`), disproved `F3` (claiming `helmet@9.0.0` omitted CSP), rejected `F4` (removing test rate-limit isolation would break `auth.register.test.js`) and `F5`, and deferred `F1` (`16kb` limit) and `F2` (`MemoryStore`), resulting in `0` additional code edits (`99/99` tests across `15` suites, `0` prod vulnerabilities, `8/8` smoke E2E). *(Subsequent manual-review multi-slot/dashboard UI updates were verified directly without Code0.)*
5. **Activity 5 — Password Recovery Security Hardening ([Review 10](docs/reviews/activity-10-review.md)):** Following password recovery implementation, Code0 flagged findings (`F-A1`–`F-A8`, whose exact verbatim list was not preserved in the prompt) across five core security verification domains. Auditing `authService.js`, `authMiddleware.js`, `User.js`, `emailService.js`, `index.html`, and `ResetPasswordPage.jsx` with Antigravity led to key fixes: eliminating SMTP-failure `503` enumeration by always returning a generic `200` alongside dummy reset-token hashing and `200ms` response padding, scoping SMTP error rollback strictly to `{ _id, resetPasswordTokenHash }` for concurrent recovery safety, introducing atomic per-user `tokenVersion` increments in `User` to invalidate prior JWTs after password resets while keeping legacy records compatible, scrubbing `?token=` from browser URLs with `<meta name="referrer" content="no-referrer" />`, and verifying `123/123` automated tests (`19` suites), live Mailpit SMTP delivery, and `10/10` browser E2E checks. *(Subsequent live **Gmail SMTP** delivery and recovery verification is recorded separately in Section `5` of [Review 10](docs/reviews/activity-10-review.md).)*

- **Earlier & Additional Foundation Reviews:** [Original Review 01 (Phase 2)](docs/evidence/activity-01-review.md) (`env.js` `CLIENT_URL` validation & `db.js` error propagation), [Original Review 02 (Schema Revision)](docs/activity-02-review.md) (`Resource.js` category message fix `M4`), [Original Review 04 (Phase 4)](docs/evidence/activity-04-review.md) (`F1`–`F3` false positives verified after an incomplete ~50k-token loop), [Original Review 05 (Phase 5)](docs/reviews/activity-05-review.md) (`0` Critical/High/Medium on resource management), [Original Review 09 (Phase 9)](docs/reviews/activity-09-review.md) (intermediate `0/9` confirmed bugs, rejected `window.location.href` CSV suggestion, and stalled final pass replaced by independent Phase 9.7 verification), [Review 11 (Enhancement Phase 2)](docs/reviews/activity-11-review.md) (hardened CSV formula injection regex for leading whitespace/control characters, deferred Blob `URL.revokeObjectURL`, and expanded export regression coverage), and [Review 12 (Enhancement Phase 3)](docs/reviews/activity-12-review.md) (Code0 hit an inconclusive repetitive loop after `10m 41s`; independent verification added polling/mark-read sequence guards, `markNotificationAsRead` `404` race handling, live `countDocuments` unread tally, `MAX_PAGE = 10000`, `12/12` browser E2E checks, and a `.brand-link.dashboard-mobile-brand` desktop CSS fix).

## Known Limitations

- **Unimplemented Deferred Scope:** Live cloud deployment, automatic `completed` status cron jobs, and booking status email or WebSocket push notifications.
- **Best-Effort Notification Delivery & Polling:** In-app notification persistence runs post-commit without background retry queues (`30`-second UI polling refreshes badges/lists; no WebSocket/SSE push alerts).
- **Large-Scale CSV Export Optimization:** `GET /api/admin/bookings/export` currently buffers matching populated records in memory rather than cursor streaming, and `Booking` omits export-specific status/date-range indexes (adequate for campus-scale datasets).
- **SMTP Verification vs. Production Email Service Configuration:** Password recovery email delivery has been verified against both local Windows **Mailpit** (`127.0.0.1:1025`, recommended for local evaluators) and live **Gmail SMTP** (`smtp.gmail.com:465`, TLS + App Password, with confirmed inbox email reception and password recovery), whereas production deployments should configure a dedicated domain-authenticated transactional email service (SPF/DKIM/DMARC relay rather than personal Gmail credentials).
- **Single-Instance Rate Limiting:** Auth rate limiters use in-memory `MemoryStore` (resets on restart; not shared across multiple server instances).
- **JWT Browser Storage:** Tokens use `localStorage` (`reservehub_token`) as an SPA assessment trade-off rather than `HttpOnly` cookies with CSRF protection (prior JWTs are now invalidated on password reset via `tokenVersion`).
- **Standalone MongoDB Concurrency Window:** Local standalone MongoDB does not support multi-document transactions across `resources` and `bookings`.
- **Analytics Metric & Assets:** Top 5 resources rank by count of approved booking requests (not booked hours); `conference-room` uses an `.svg` fallback while the other 8 categories use `.jpg` images.

## Application Screenshots

### 1. Landing Page
Public overview introducing ReserveHub's role-verified campus scheduling and approval workflow.

![ReserveHub landing page with hero calendar illustration and scheduling workflow overview](docs/screenshots/01-landing-page.png)

### 2. Account Registration
Public signup for Faculty and Club Heads (`clubName` required for club heads) submitting `pending` requests for admin review.

![Club Head registration form displaying role selection, institutional metadata, and masked password input](docs/screenshots/02-registration.png)

### 3. Faculty & Club Head Dashboard
Personal booking status metrics positioned cleanly above recent reservation activity.

![Faculty dashboard displaying booking status summary cards and recent reservations](docs/screenshots/03-user-dashboard.png)

### 4. Active Resource Catalog
Searchable active campus resource catalog displaying capacities, categories, and direct booking entry points.

![Resource catalog showing campus spaces, capacities, categories, search bar, and booking buttons](docs/screenshots/04-resource-catalog.png)

### 5. Daily Consecutive Multi-Hour Booking
Fixed `08:00–20:00` IST slots supporting `1–8` consecutive hours, live duration calculation, purpose entry, and submission.

![Daily availability grid showing booked slots, three consecutive selected hours, booking purpose, and summary](docs/screenshots/05-daily-booking.png)

### 6. Weekly Resource Availability Calendar
Seven-day (`Monday–Sunday`) availability view with week navigation, status legend, and one-click Daily View handoff.

![Monday-to-Sunday weekly availability matrix displaying green available, red booked, and grey past slots](docs/screenshots/06-weekly-calendar.png)

### 7. Smart Alternative Slot Suggestions
Ranked same-day and 7-day lookahead alternative open time windows for preferred durations (`1–8` hours).

![Daily booked slot view alongside Find Alternative Slots displaying three ranked open time ranges](docs/screenshots/07-alternative-slots.png)

### 8. My Bookings & Self-Service Cancellation
Personal reservation history with status filters, administrator notes, and owner-only cancellation controls.

![My Bookings table showing filter tabs, status badges, admin notes, and cancel buttons](docs/screenshots/08-my-bookings.png)

### 9. Admin Analytics Dashboard
Live MongoDB-backed KPIs, resource totals, booking status distribution across all five statuses, and Top 5 booked resources.

![Admin dashboard displaying KPI totals, Quick Actions, booking status distribution, and top five resource bars](docs/screenshots/09-admin-dashboard.png)

### 10. User Approval Management
Single-level administrator review queue to inspect, approve, or reject institutional Faculty and Club Head registrations.

![User approval management table listing pending, approved, and rejected faculty and club head accounts](docs/screenshots/10-user-approval.png)

### 11. Resource Management
Admin interface for adding facilities, updating details, and toggling active/inactive visibility across `9` categories.

![Manage Resources admin table displaying active facilities, inactive Maintenance Room, edit, and status toggles](docs/screenshots/11-resource-management.png)

### 12. Review & Approve Bookings
Centralized booking review queue enforcing atomic conflict protection against overlapping approved reservations.

![Review Bookings table with status filters, requester details, and approve or reject controls](docs/screenshots/12-booking-approval.png)

### 13. Forgot Password Request
Public recovery request page linked from Login, displaying the institutional email form before sending a 15-minute reset link.

![Forgot Password form with ReserveHub header, email input field, Send Reset Link button, and Back to Login link](docs/screenshots/13-forgot-password.png)

### 14. Password Reset Email Delivery (Mailpit)
Rendered HTML reset email captured in the local Mailpit sandbox inbox showing sender headers, 15-minute single-use instructions, and action button without exposing raw reset tokens.

![Local Mailpit inbox displaying the delivered Reset your ReserveHub password HTML email preview](docs/screenshots/14-reset-password-email.png)

### 15. Reset Password Form
Password reset form after URL query token scrubbing (`?token=` removed), enforcing 8-character minimum to 72 UTF-8 byte confirmation rules.

![Reset Password form on /reset-password showing masked New Password and Confirm New Password fields](docs/screenshots/15-reset-password.png)

### 16. Admin Booking CSV Export
Admin Review Bookings interface displaying active status, resource, and IST date-range filters (`From` / `To`) paired with authenticated **Export CSV** download controls.

![Review Bookings table with active From and To date filters, booking rows, and Export CSV button](docs/screenshots/16-admin-csv-export.png)

### 17. Admin In-App Notifications
Administrator header notification bell dropdown (`5 new`) displaying registration, booking request, and booking cancellation alerts with `Mark all read` and relative timestamps.

![Admin dashboard with open notification panel showing booking cancelled, new booking request, and new account registration items](docs/screenshots/17-admin-notifications.png)

### 18. User In-App Notifications
Faculty notification center displaying paginated booking approval and rejection alerts (`Page 1 of 2`), unread indicators, and relative `Just now` / `4m ago` / `2h ago` timestamps.

![Faculty dashboard with paginated in-app notifications panel displaying booking approval and rejection notices](docs/screenshots/18-user-notifications.png)
