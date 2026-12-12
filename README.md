# ReserveHub

**Smart College Resource Reservation and Approval Management System** — A full-stack MERN application for managing shared college resources (meeting rooms, conference rooms, study rooms for placement training, laboratories, seminar halls, auditoriums, classrooms, equipment, and multipurpose spaces), checking availability, submitting one-hour booking requests, and coordinating administrator approvals.

> **Current Development Status:** **Phases 1–8 Complete (Verified)** — Full-stack MERN monorepo with React + Vite plain-CSS SPA frontend (`client/`), Node.js + Express v5 backend (`server/`), MongoDB + Mongoose models (`User`, `Resource`, `Booking`), `HS256` JWT authentication and RBAC, admin user verification, resource & availability management (`Asia/Kolkata`, `08:00–20:00 IST`), atomic booking approvals/cancellations with partial unique conflict indexes, Phase 7 frontend integration, and Phase 8 security & integration hardening (`express-rate-limit` auth throttling, `helmet` security headers, `16kb` JSON payload limits with `413` handling, error-path table refreshes, and registration `maxLength` parity). Verified with **99/99 automated backend tests across 15 suites**, **0 production dependency vulnerabilities**, clean `oxlint` (`0 warnings, 0 errors`) and `vite build`, **46/46 Phase 7.9 browser E2E scenarios**, and **8/8 Phase 8.6 browser smoke scenarios** (`0` console errors; `reservehub` dev database preserved). Phases 9–10 are **planned and not yet implemented**.

---

## Problem Statement

Colleges and academic institutions share limited spaces and equipment across faculty members, student clubs, and administrative teams. Manual scheduling via spreadsheets, paper registers, or emails often leads to:

- Double-bookings and overlapping approvals
- Lack of centralized visibility into slot availability fetched from a backend source
- Difficulty verifying requester eligibility (faculty vs. club heads) before granting resource access
- Slow coordination and poor tracking of pending requests, approvals, and cancellations

## Proposed Solution

ReserveHub centralizes college resource scheduling and approval into a single role-based web application with three roles (`faculty`, `club_head`, and `admin`) and **no regular student access**:

- **Faculty and Club Heads** can register publicly by providing required institutional details (`institutionalId`, `department`, and `clubName` for `club_head`), then gain access only after manual **admin** verification and approval (demonstrated with fictional institutional records for the internship assessment).
- **Approved Faculty and Club Heads** can browse active resources, inspect one-hour slot availability fetched from the backend, submit booking requests with a required `purpose` directly to the `admin` (no multi-level approval), and view or cancel their own bookings.
- **Administrators** (provisioned via CLI script, never via public registration) manage user account approvals (`pending`, `approved`, `rejected`), manage resources, and review booking requests (`pending`, `approved`, `rejected`) while preventing concurrent conflicting approvals.

## Implemented vs. Planned Functionality

### Implemented (Phases 1–8)
- **Integration & Security Hardening (Phase 8):**
  - **Authentication Rate Limiting (`server/middleware/rateLimitMiddleware.js`, `server/routes/authRoutes.js`):** Independent `express-rate-limit` (`^8.7.6`) limiters on `POST /api/auth/login` (`10` requests / IP / `15` min) and `POST /api/auth/register` (`5` requests / IP / `15` min) with standard `RateLimit-*` headers enabled, legacy `X-RateLimit-*` headers disabled, HTTP `429` JSON `{ success: false, message }`, and configurable `createApp` / `createAuthRouter` isolation for tests without weakening production/development limits or setting `trust proxy`.
  - **HTTP Security Headers & Body Limits (`server/app.js`, `server/middleware/errorMiddleware.js`):** Added `helmet()` (`^9.0.0`), explicitly disabled `X-Powered-By`, and capped request bodies at `express.json({ limit: '16kb' })` with explicit HTTP `413` JSON handling (`Request payload is too large`).
  - **Frontend Integration Polish (`AdminUsersPage.jsx`, `MyBookingsPage.jsx`, `RegisterPage.jsx`):** Added `{ preserveError = false }` table refresh on failed review/cancellation mutations (matching `AdminBookingsPage.jsx`), aligned client registration `maxLength` attributes/validation (`100`/`50`/`100`/`100`) with `authValidator.js`, and verified live HTTP `429` alert rendering on `/login` and `/register`.
- **Complete React + Vite Frontend & Integration (Phases 1 & 7):**
  - **Design System & Reusable Components:** Plain CSS token system (`variables.css`, `global.css`) with purple/navy theme, Flexbox/Grid layouts, SVG illustrations (`HeroCalendarIllustration`, `AuthWaves`), category resource photos (plus `conference-room.svg` fallback), and shared UI components (`Navbar`, `Sidebar`, `AuthLayout`, `DashboardLayout`, `AlertBanner`, `ConfirmDialog`, `EmptyState`, `LoadingSpinner`, `StatCard`, `StatusBadge`, `ResourceCard`, `ResourceFormModal`).
  - **Authentication & Route Protection:** Axios `apiClient` (`VITE_API_URL`) with Bearer JWT header attachment, session restoration via `GET /api/auth/me` inside `AuthProvider`, automatic logout/notice on `401`, and route guards (`GuestRoute`, `ProtectedRoute`, `RoleRoute`) enforcing `faculty`, `club_head`, and `admin` separation.
  - **Post-Review Improvements (Post-Phase 8):**
    - **Consecutive Multi-Slot Booking UI (`ResourceBookingPage.jsx`, `dateTime.js`):** Faculty and club head users can select one or multiple consecutive available one-hour slots on the same IST date, clear selections, see adjacent/non-consecutive selection guards (`AlertBanner`), inspect `Start Time`, `End Time`, and `Total Duration`, and view full multi-hour time ranges across dashboards, booking history, and admin views.
    - **Simplified User Dashboards (`UserDashboardPage.jsx`):** Removed the redundant `Quick Actions` block from Faculty and Club Head dashboards so `Recent Bookings` appears directly beneath booking stat cards while keeping the `Browse Resources` CTA inside the `No Bookings Yet` empty state (`AdminDashboardPage.jsx` unchanged).
    - **Cleaner Read-Only Modals (`AdminUsersPage.jsx`, `AdminBookingsPage.jsx`):** Removed the redundant bottom `Close` button from read-only **User Account Details** and **Booking Request Details** modals while retaining the top-right `×` close control, backdrop click, `Escape` key dismissal, and all `Cancel`/`Save`/action buttons in editable forms and confirmation dialogs (`ResourceFormModal`, `ConfirmDialog`).
    - **Multi-Hour Conflict Protection & Legacy Backfill (`Booking.js`, `bookingService.js`, `slotTime.js`, `server.js`):** Generalized IST slot validation (`validateIstBookingRange`) to single-hour or multi-hour whole-hour ranges within `08:00–20:00` IST on the same date, added `slotStarts` (`select: false`) and two multikey partial unique indexes (`{ resourceId: 1, slotStarts: 1 }` for `approved` and `{ userId: 1, resourceId: 1, slotStarts: 1 }` for `pending`), updated overlap detection (`startTime < endTime && endTime > startTime`), and added idempotent startup `backfillLegacyBookingSlotStarts()` after `Booking.init()` so legacy bookings without `slotStarts` remain backward compatible.
  - **Public Views:** Landing page (`/`), Login (`/login`), Role-aware Registration (`/register` supporting `faculty` and `club_head` with conditional `clubName` validation and pending-approval instructions), and themed `NotFoundPage` (`*`).
  - **Faculty & Club Head Workflows:** Personal booking summary dashboard (`/dashboard`), active resource catalog with category filtering, client-side search, and defensive disabled state for inactive `ResourceCard` items (`/resources`), `Asia/Kolkata` date & 12 hourly `08:00–20:00 IST` single/consecutive multi-slot booking view (`/resources/:id/book`), and status-filtered personal booking history with owner cancellation (`/my-bookings`).
  - **Administrator Workflows:** Live summary dashboard (`/admin/dashboard`), user approval/rejection table with status/role filters and optional `rejectionReason` (`/admin/users`), resource creation/editing and idempotent activate/deactivate controls (`/admin/resources`), and booking review table with non-blocking resource-filter error warning/retry banner, approve/reject `adminNote`, and visible `409 Conflict` alert handling (`/admin/bookings`).
- **Validated Environment Configuration (`server/config/env.js`):** Centralized `dotenv` loading and startup validation for `MONGO_URI` (required), `PORT` (`1–65535`, default `5000`), `NODE_ENV` (default `development`), `CLIENT_URL` (explicit valid HTTP/HTTPS origin required in `production`; defaults to `http://localhost:5173` in non-production; rejects wildcards, paths, queries, and credentials), `JWT_SECRET` (required, `>= 32` UTF-8 bytes in all environments), and `JWT_EXPIRES_IN` (defaults to `1d`; numeric strings converted to seconds).
- **MongoDB Connection & Startup Index/Backfill Initialization (`server/config/db.js`, `server/server.js`):** Async Mongoose connection with credential-sanitized error propagation; `startServer()` explicitly awaits `Promise.all([User.init(), Resource.init(), Booking.init()])` and runs idempotent `backfillLegacyBookingSlotStarts()` after `connectDB()` so all unique, partial unique, and multikey `slotStarts` indexes protect both new and legacy booking records before `app.listen(env.port)`, exiting non-zero on startup failure.
- **Mongoose Models & Indexes (`server/models/`):**
  - `User`: `name`, `email` (unique, lowercase, trimmed), `password` (`select: false`), `role` (required, no default, enum `['club_head', 'faculty', 'admin']`), `approvalStatus` (`['pending', 'approved', 'rejected']`, default `'pending'`), `institutionalId` & `department` (required for `faculty` and `club_head`), `clubName` (required for `club_head` only), optional `reviewedBy`/`reviewedAt`/`rejectionReason`, `timestamps`, and `{ approvalStatus: 1, role: 1 }` index.
  - `Resource`: `name`, `description`, `category` (9 categories: `meeting-room`, `conference-room`, `study-room` for placement training, `laboratory`, `seminar-hall`, `auditorium`, `classroom`, `equipment`, `other`; error message derived from `RESOURCE_CATEGORIES`), integer `capacity >= 1`, `isActive` (default `true`), `timestamps`, and `{ category: 1, isActive: 1 }` index.
  - `Booking`: `userId` (`ref: 'User'`), `resourceId` (`ref: 'Resource'`), `startTime`, `endTime` (`endTime > startTime`), required non-empty trimmed `purpose` (`1–500` chars), `status` (`['pending', 'approved', 'rejected', 'cancelled', 'completed']`, default `'pending'`), optional `reviewedBy`/`reviewedAt`/`adminNote`, `slotStarts` (`[Date]`, `select: false`, auto-populated for whole-hour ranges `<= 24h` via `pre('validate')`), `timestamps`, conflict/history indexes, partial unique `{ resourceId: 1, startTime: 1 }` & `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`), and partial unique `{ userId: 1, resourceId: 1, startTime: 1 }` & `{ userId: 1, resourceId: 1, slotStarts: 1 }` (`status: 'pending'`).
- **Authentication & Role-Based Authorization (Phase 3):**
  - **Registration (`POST /api/auth/register`):** Public registration restricted to `faculty` and `club_head` (rejects `admin` and administrative field overrides with `403`, rejects invalid/legacy roles with `400`), hashes passwords using `bcryptjs` (`10` salt rounds, `8` chars min to `72` UTF-8 bytes max), enforces server-side `approvalStatus: 'pending'`, handles duplicate emails (`409`), and returns sanitized user details with no JWT.
  - **Login (`POST /api/auth/login`):** Normalizes email, verifies password via `bcryptjs.compare` with timing-safe dummy comparison and generic `401` on invalid credentials, blocks `pending`/`rejected` accounts (`403`) after credential verification, and issues `HS256` JWTs (`sub`, `role`, positive `exp`).
  - **Current User (`GET /api/auth/me`):** Protected by Bearer JWT middleware returning sanitized user details (`200`) without `password` or internal fields.
  - **Middleware (`server/middleware/authMiddleware.js`):** `protect` (case-insensitive `Bearer` scheme, `HS256` verification, mandatory valid `exp` claim, live MongoDB user lookup, `approvalStatus === 'approved'` enforcement) and `authorizeRoles(...roles)` (verifies `req.user`, `approvalStatus === 'approved'`, and database `role` in `['club_head', 'faculty', 'admin']`).
  - **Initial Admin Provisioning (`server/scripts/seedAdmin.js`):** Idempotent CLI script (`npm run seed:admin`) reading `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` from environment variables; refuses to promote non-admins or reactivate non-approved admins.
- **Admin User Approval Management (Phase 4 — `/api/admin/users`):**
  - **Admin-Only Access:** All endpoints require `protect` + `authorizeRoles('admin')`; administrator accounts are excluded from list queries and blocked (`403`) from detail/approval endpoints.
  - **Endpoints:** `GET /api/admin/users` (optional `approvalStatus` and `role` filters), `GET /api/admin/users/:id`, `PATCH /api/admin/users/:id/approve`, and `PATCH /api/admin/users/:id/reject` (optional `rejectionReason`).
  - **Atomic Transitions & Auditing:** Uses atomic conditional `findOneAndUpdate` (`approvalStatus: 'pending'`) to prevent concurrent approve/reject races (`409 Conflict` on repeated, invalid, or losing concurrent transitions), recording `reviewedBy` (admin ID string) and `reviewedAt`.
  - **Strict Validation:** Rejects invalid `ObjectId` params, invalid/unexpected query params, and unexpected body fields (`400 Bad Request`).
- **Resource Management (Phase 5 — `/api/resources`):**
  - **Role-Based Access:** All routes require `protect`; reading (`GET /api/resources`, `GET /api/resources/:id`) permits approved `admin`, `faculty`, and `club_head`; creation, detail updates, and status updates (`POST`, `PATCH /:id`, `PATCH /:id/status`) are restricted to `admin` (`403 Forbidden` for non-admins).
  - **Active Visibility & Filtering:** Non-admin list and detail queries enforce `isActive: true` at the database query level (non-admin direct requests for inactive resources return `404 Resource not found`; non-admin `?isActive=true|false` filter attempts return `403`). Admins view both active and inactive resources by default and can filter by `?category=...` and `?isActive=true|false`.
  - **Strict Validation & Idempotency:** Rejects invalid ObjectIds, duplicate/array/object-shaped query params, unexpected body/query fields, non-integer capacities, invalid categories, and non-boolean `isActive` values (`400 Bad Request`). Uses atomic `findByIdAndUpdate` with schema validation enabled; redundant `PATCH /api/resources/:id/status` requests are idempotent (`200 OK`). Duplicate resource names remain allowed by design (`L1`).
- **Booking Management & Availability (Phase 6 + Consecutive Multi-Slot Update — `/api/resources/:id/availability` & `/api/bookings`):**
  - **1-Hour & Consecutive Multi-Hour Slots (`08:00–20:00` IST):** Enforces `Asia/Kolkata` (`UTC+05:30`) exact-hour alignment on `startTime` and `endTime`, positive whole-hour duration (`1–12` consecutive hours on the same IST date within **`08:00–20:00` IST**), strict ISO-8601 timezone offsets, calendar date validation (rejecting impossible dates like `2026-02-29` / `2026-02-30`), and future-slot checks (`400 Bad Request` on invalid, misaligned, out-of-hours, or past slots).
  - **Availability & Overlapping Pending Rules:** Only `approved` bookings mark overlapping hourly slots unavailable (`isAvailable: false`) across every covered hour; multiple different `faculty` and `club_head` users may submit overlapping `pending` requests for open slots, while overlapping `pending` submissions from the same user are blocked (`409 Conflict`) at both service level (`startTime < endTime && endTime > startTime`) and DB multikey partial unique index level (`{ userId: 1, resourceId: 1, slotStarts: 1 }`, `status: 'pending'`).
  - **Atomic Lifecycle & Overlap Concurrency Prevention:** New bookings (`faculty` and `club_head` only; `admin` blocked with `403`) default to `pending`. Admins list all bookings and atomically `approve` or `reject` `pending` requests, backed by the partial unique index `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`) to reject even partially overlapping concurrent approvals (e.g., `09:00–12:00` vs `10:00–12:00` IST) with `409 Conflict`. Resource deactivation preserves existing bookings while blocking approval (`409`) of pending requests on inactive resources.
  - **Owner-Only Cancellation:** Booking owners (`faculty`, `club_head`, or `admin` for their own bookings) can cancel future `pending` or `approved` bookings (`200 OK`), freeing availability immediately; non-owners receive `403 Forbidden`.
- **Centralized Error Handling (`server/utils/AppError.js`, `server/middleware/errorMiddleware.js`):** `notFound` (`404`) and `errorHandler` handling `AppError`, Mongoose `ValidationError` (`400`), `CastError` (`400`), MongoDB duplicate key `11000` (`409`), malformed JSON (`400`), and safe unexpected `500` responses with credential-redacted server logs.
- **Database-Aware Health API (`GET /api/health`):** Reports `200` (`ok`) when MongoDB is connected or `503` (`degraded`) when disconnected, including `success`, `status`, `message`, `database`, `uptime`, and `timestamp`.
- **Idempotent Resource Seed Script (`server/scripts/seed.js`):** Non-destructive seeding of **15 sample resources** (`14` active across all 9 categories including study rooms for placement training, and `1` inactive `Maintenance Room`) via `npm run seed`, verified idempotent (`0 inserted, 15 skipped`).
- **Automated & Live Verification:** **102 automated backend tests across 15 suites** (`102 passed, 0 failed, 0 skipped` on `reservehub_test`), isolated legacy-DB upgrade simulation (`reservehub_legacy_sim`), **6/6 post-review browser E2E scenarios** (`reservehub_review_verify`), **8/8 Phase 8.6 smoke E2E scenarios** (`reservehub_phase8_smoke_verify`), **46/46 Phase 7.9 browser scenarios** (`reservehub_phase7_e2e_verify`), and **16/16 Phase 6 live HTTP scenarios** (`reservehub_e2e_verify`).
- **CodeZero Reviews & Verification:**
  - Activity 1 ([docs/code0-experience.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/code0-experience.md), [docs/evidence/activity-01-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-01-review.md)): Implemented hardening for `H3`, `M7`, and `M8`.
  - Activity 2 ([docs/activity-02-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/activity-02-review.md)): Applied accepted fix `M4` in `Resource.js`.
  - Activity 3 ([docs/evidence/activity-03-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-03-review.md)): Conditional-pass Phase 3 review, supplementary verification of uninspected files, and 3 targeted fixes in `authMiddleware.js`.
  - Activity 4 ([docs/evidence/activity-04-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-04-review.md)): Phase 4 focused CodeZero review (`F1`–`F3`); all three findings verified as already implemented or false positives with zero active defects found.
  - Activity 5 ([docs/reviews/activity-05-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-05-review.md)): Phase 5 CodeZero review (`0` Critical, `0` High, `0` Medium, `2` Low); `L1` retained by design and `L2` deferred; zero source fixes required.
  - Activity 6 ([docs/reviews/activity-06-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-06-review.md)): Phase 6 CodeZero review (`11` findings: `7` false positives, `2` intentional design decisions, `2` confirmed defects `F5` and `F6` fixed in `Booking.js`, `bookingService.js`, and `server.js`).
  - Activity 7 ([docs/reviews/activity-07-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-07-review.md)): Phase 7 CodeZero frontend review (`0` Critical, `0` High, `1` Medium, `4` Low); accepted fixes `F1` (`ResourceCard.jsx`) and `F2` (`AdminBookingsPage.jsx`, `AdminPages.css`) implemented, `F3` & `F5` rejected, and `F4` deferred.
  - Activity 8 ([docs/reviews/activity-08-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-08-review.md)): Phase 8 CodeZero review (`0` Critical, `0` High, `2` Medium, `6` Low); independent verification rejected `F3`, `F4`, and `F5`, confirmed `F6`–`F8`, deferred `F1` and `F2`, and required zero additional code changes.

### Planned Roadmap (Phases 9–10 — Not Yet Implemented)
- **Phase 9:** Deployment.
- **Phase 10:** Documentation and final submission.

### Known Limitations & Deferred Production Hardening
- **Single-Instance Rate-Limit Store (`Activity 8 F2`):** Auth rate limiters use `express-rate-limit`'s default in-memory `MemoryStore`, which resets on server restart and is not shared across multi-instance deployments (Redis deferred outside assessment scope).
- **Dev-Only Dependency Advisories:** `npm audit --omit=dev` reports **`0` vulnerabilities** in production dependencies; dev-only `npm audit` flags `2` moderate `minimatch` advisories solely under `nodemon` (`npm audit fix --force` avoided to prevent a breaking `nodemon` downgrade).
- **Password-Change Token Revocation:** Invalidation of previously issued JWTs after a password change (e.g., via `passwordChangedAt` or `tokenVersion`) is deferred to production hardening.
- **JWT Client Storage (`Activity 7 F4`):** Bearer tokens are persisted in `localStorage` for this SPA assessment phase; production hardening should migrate to `HttpOnly` cookies with CSRF protection.
- **Conference Room Asset & Mockup Comparison:** `client/src/assets/resources/conference-room.svg` serves as the local SVG fallback for the `conference-room` category while the other 8 categories use `.jpg` photographs; pixel-accurate visual verification against the original UI mockup attachment is unavailable where the mockup image file is not present in the repository.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React `19` (`react` `^19.3.1`, `react-dom` `^19.3.1`), Vite (`^8.4.0`), Plain CSS (CSS variables, Flexbox, Grid), React Router (`^7.18.7`), Axios (`^1.22.0`), Lucide React (`^1.89.0`), `oxlint` (`^1.94.0`) |
| Backend | Node.js, Express.js v5 (ES Modules), `helmet` (`^9.0.0`), `express-rate-limit` (`^8.7.6`), `cors`, `dotenv` |
| Database | Local MongoDB with Mongoose |
| Authentication | `bcryptjs` (`^3.0.3`), `jsonwebtoken` (`^9.0.3`, HS256 Bearer JWT) |
| Testing | Node.js built-in test runner (`node:test`), `node:assert/strict`, native `fetch`, Playwright/webview browser E2E |
| Language | JavaScript |
| Version Control | Git & GitHub |

## Frontend Routes & Access Control (Phase 7)

| Route | Access | View / Purpose |
| --- | --- | --- |
| `/` | Public | `LandingPage` with navbar (`Home`, `About`, `Login`, `Register`), hero section, calendar illustration, and feature overview |
| `/login`, `/register` | `GuestRoute` (unauthenticated only) | `LoginPage` (`email`/`password` sign-in) & `RegisterPage` (`faculty`/`club_head` registration with pending notice); authenticated users redirect to role default route |
| `/dashboard` | `ProtectedRoute` + `faculty`, `club_head` | `UserDashboardPage` booking stat cards directly above `Recent Bookings` (with `Browse Resources` CTA inside empty state) |
| `/resources` | `ProtectedRoute` + `faculty`, `club_head` | `ResourcesPage` active resource catalog, category filter, client search, and `ResourceCard` |
| `/resources/:id/book` | `ProtectedRoute` + `faculty`, `club_head` | `ResourceBookingPage` resource details, `Asia/Kolkata` date selector, 12 daily `08:00–20:00 IST` slots with consecutive multi-slot selection (`Start Time`, `End Time`, `Total Duration`), and booking submission form |
| `/my-bookings` | `ProtectedRoute` + `faculty`, `club_head` | `MyBookingsPage` status tabs, admin notes, and owner cancellation dialog |
| `/admin/dashboard` | `ProtectedRoute` + `admin` | `AdminDashboardPage` user, pending approval, resource, and booking summaries |
| `/admin/users` | `ProtectedRoute` + `admin` | `AdminUsersPage` account filtering, inspection modal, and approve/reject workflows |
| `/admin/resources` | `ProtectedRoute` + `admin` | `AdminResourcesPage` resource catalog management, create/edit modal, and status toggle |
| `/admin/bookings` | `ProtectedRoute` + `admin` | `AdminBookingsPage` status/resource filtering (with non-blocking filter error/retry alert), approval/rejection review, and `409 Conflict` alert handling |
| `*` | Public | `NotFoundPage` themed 404 fallback |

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
│   │   ├── services/           # apiClient.js, authService.js, adminUserService.js, resourceService.js, bookingService.js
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
│   │   ├── adminUserController.js  # Admin user approval handlers
│   │   ├── authController.js       # Auth handlers (register, login, getMe)
│   │   ├── bookingController.js    # Availability & booking handlers
│   │   └── resourceController.js   # Resource CRUD & status handlers
│   ├── middleware/
│   │   ├── authMiddleware.js       # protect & authorizeRoles middleware
│   │   ├── errorMiddleware.js      # notFound (404), 413 JSON & errorHandler
│   │   └── rateLimitMiddleware.js  # Login (10/15m) & register (5/15m) limiters
│   ├── models/
│   │   ├── Booking.js          # Booking schema, BOOKING_STATUSES & partial unique indexes
│   │   ├── Resource.js         # Resource Mongoose schema, RESOURCE_CATEGORIES & index
│   │   └── User.js             # User Mongoose schema & indexes
│   ├── routes/
│   │   ├── adminUserRoutes.js  # /api/admin/users routes
│   │   ├── authRoutes.js       # /api/auth routes (with configurable limiters)
│   │   ├── bookingRoutes.js    # /api/bookings routes
│   │   └── resourceRoutes.js   # /api/resources & availability routes
│   ├── scripts/
│   │   ├── seed.js             # Idempotent 15-resource seeder
│   │   └── seedAdmin.js        # Idempotent initial admin provisioning CLI
│   ├── services/
│   │   ├── adminUserService.js # Atomic user approval/rejection & formatting
│   │   ├── authService.js      # Auth business logic, hashing, HS256 JWT, sanitization
│   │   ├── bookingService.js   # Slot availability, booking lifecycle & concurrency guards
│   │   └── resourceService.js  # Resource queries, visibility scoping & atomic updates
│   ├── tests/                  # Automated backend tests (node:test)
│   │   ├── admin.users.test.js
│   │   ├── api.test.js
│   │   ├── auth.login.test.js
│   │   ├── auth.me.test.js
│   │   ├── auth.middleware.test.js
│   │   ├── auth.register.test.js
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
│   │   └── slotTime.js         # Asia/Kolkata IST 1-hour slot & calendar helpers
│   ├── validators/
│   │   ├── adminUserValidator.js   # Admin user query, param & body validation
│   │   ├── authValidator.js        # Input validation for register & login
│   │   ├── bookingValidator.js     # Availability & booking param/query/body validation
│   │   └── resourceValidator.js    # Resource param, query & payload validation
│   ├── app.js                  # Express app setup (CORS, JSON, health, auth, admin, resources, bookings, errors)
│   ├── server.js               # DB connection, index initialization & HTTP server startup
│   ├── .env.example
│   ├── package-lock.json
│   └── package.json
├── docs/
│   ├── evidence/
│   │   ├── activity-01-review.md
│   │   ├── activity-03-review.md
│   │   └── activity-04-review.md
│   ├── reviews/
│   │   ├── activity-05-review.md   # Phase 5 CodeZero review & verification
│   │   ├── activity-06-review.md   # Phase 6 CodeZero review & E2E verification
│   │   ├── activity-07-review.md   # Phase 7 CodeZero frontend review & E2E verification
│   │   └── activity-08-review.md   # Phase 8 CodeZero security review & verification
│   ├── activity-02-review.md   # Phase 2 CodeZero verification & Resource M4 fix
│   ├── architecture.md         # Implemented architecture, schemas & planned workflows
│   └── code0-experience.md     # Log of actual Code0 development activities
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
npm run lint    # oxlint: 0 warnings, 0 errors (43 files)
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

## Booking Management & Availability API Reference (Phase 6 + Multi-Slot Update)

All endpoints require `Authorization: Bearer <jwt>` (`protect`). Slots follow exact-hour windows between **`08:00` and `20:00` (`Asia/Kolkata`, UTC+05:30)** (`12` daily 1-hour slots; bookings may span `1` or multiple consecutive hours on the same IST date). `Booking` indexes—including both `startTime` partial unique indexes and both `slotStarts` multikey partial unique indexes (`approved` resource slots and `pending` per-user resource slots)—are initialized alongside idempotent `backfillLegacyBookingSlotStarts()` before HTTP startup in `server.js`.

| Method & Path | Access | Purpose | Expected Status Codes |
| --- | --- | --- | --- |
| `GET /api/resources/:id/availability?date=YYYY-MM-DD` | Approved `admin`, `faculty`, `club_head` | Return 12 daily `Asia/Kolkata` slots (`approved` bookings block `isAvailable` across every covered hour; `pending` bookings do not reserve slots). Non-admins receive `404` on inactive resources; admins receive `400`. | `200`, `400`, `401`, `403`, `404` |
| `POST /api/bookings` | Approved `faculty`, `club_head` (`admin` -> `403`) | Submit a future 1-hour or consecutive multi-hour `pending` request within `08:00–20:00` IST (`resourceId`, `startTime`, `endTime`, `purpose`). Rejects overlapping same-user `pending` requests and overlapping `approved` bookings (`409`). | `201`, `400`, `401`, `403`, `404`, `409` |
| `GET /api/bookings/my` | Approved `faculty`, `club_head`, `admin` | List caller's own bookings (optional `?status=...`). Never exposes user passwords. | `200`, `400`, `401`, `403` |
| `GET /api/bookings` | `admin` only | List all bookings (optional `?status=...`, `?resourceId=...`, `?userId=...`). | `200`, `400`, `401`, `403` |
| `GET /api/bookings/:id` | `admin` or booking owner (`faculty`/`club_head`) | Retrieve single booking with sanitized user/resource details (`403` for non-owners). | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/bookings/:id/approve` | `admin` only | Atomically approve a `pending` future booking on an active resource (`adminNote` optional); concurrent conflicting approvals return `409`. | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/bookings/:id/reject` | `admin` only | Atomically reject a `pending` booking (`adminNote` optional). | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/bookings/:id/cancel` | Owner only (`faculty`, `club_head`, `admin`) | Cancel own future `pending` or `approved` booking (`403` for non-owners; frees slot immediately if previously `approved`). | `200`, `400`, `401`, `403`, `404`, `409` |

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
- **Latest Verified Automated Backend Test Run:** **102 passed, 0 failed, 0 skipped** across **15 suites** (`node --test --test-concurrency=1 tests/*.test.js` on `reservehub_test`), covering consecutive multi-hour bookings, partial-overlap concurrency conflicts, legacy `slotStarts` backfill compatibility, and Phase 8 security checks.
- **Legacy DB Upgrade Simulation (`reservehub_legacy_sim`):** Verified pre-upgrade `bookings` collection with `4` legacy indexes and `2` single-hour bookings missing `slotStarts`: `Booking.init()` added the `slotStarts` indexes (`7` total indexes), `backfillLegacyBookingSlotStarts()` backfilled both documents on Pass 1 (`updated: 2`) and no-oped cleanly on Pass 2 (`scanned: 0`), and a conflicting overlapping multi-hour `approved` insert was rejected with MongoDB `11000`.
- **Production Dependency Audit (`server` `npm audit --omit=dev`):** **`0` vulnerabilities**.
- **Post-Review Browser E2E Verification (`reservehub_review_verify`):** **6/6 scenario groups passed** (`http://localhost:5174` -> isolated `http://localhost:5041` -> `reservehub_review_verify`, `0` console errors, `0` unexpected network errors), covering simplified `UserDashboardPage`, non-consecutive guard & single-hour booking, 3-hour consecutive selection & `Recent Bookings`, club head overlapping pending request, admin modal `×`/`Escape` dismissal without bottom `Close` buttons, `409` partial-overlap conflict handling, and multi-hour cancellation freeing all covered slots.
- **Phase 8.6 Browser Smoke Verification (`reservehub_phase8_smoke_verify`):** **8/8 smoke scenarios passed** (registration/approval, login, admin resource CRUD/toggle, browsing & IST availability, booking request, admin approval, user cancel, and logout/protected route redirect) with **0 console errors** and **0 uncaught page errors**.
- **Phase 7.9 Browser End-to-End Verification (`reservehub_phase7_e2e_verify`):** **46/46 scenarios passed** (`44` via genuine live backend interactions and `2` controlled fixtures — Scenario `39` inactive `ResourceCard` rendering and Scenario `40` `/admin/bookings` resource-filter warning/Retry recovery) across desktop (`1280x800`) and mobile (`390x844`) viewports with **0 console errors** and **0 uncaught page errors**.
- **Phase 6 HTTP E2E & MongoDB Verification (`reservehub_e2e_verify`):** **16/16 live HTTP scenarios passed** via native `fetch`, verifying UTC/IST slot timestamps, references, zero duplicate approved conflicts, and partial unique indexes.
- **Frontend Verification:** `npm run lint` (`oxlint`: **0 warnings and 0 errors** across `43` files) and `npm run build` (`vite build` production bundle) passed cleanly.
- **Health Endpoint Check:** `GET /api/health` returned HTTP `200` (`status: "ok"`, `database: "connected"`).
