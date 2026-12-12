# ReserveHub Architecture

This document describes the architecture for **ReserveHub**, a **college resource reservation and approval management system**, covering the implemented Phases 1–8 application and the planned Phase 9–10 deployment and final submission milestones.

> **Implementation Scope:**
> - **Implemented (Phases 1–8):** Complete React + Vite plain-CSS SPA frontend (`client/`), centralized environment & JWT validation (`server/config/env.js`), Mongoose connection (`server/config/db.js`), startup index initialization + server orchestration (`server/server.js`), Express app (`helmet`, `X-Powered-By` disabled, `16kb` JSON limit, `GET /api/health`), authentication rate limiting (`server/middleware/rateLimitMiddleware.js`), `User`/`Resource`/`Booking` models (`server/models/`), centralized error handling (`AppError`, `errorMiddleware` with `413` JSON handling), idempotent 15-resource & admin CLI seeders, Phase 3–6 REST APIs, Phase 8.4 frontend polish (`preserveError` refresh-on-error and registration `maxLength` parity), **99/99 automated backend tests across 15 suites**, **0 production dependency vulnerabilities**, and **8/8 Phase 8.6 browser smoke scenarios** (`reservehub_phase8_smoke_verify`).
> - **Planned (Phases 9–10 — Not Yet Implemented):** Production deployment, automatic past-booking `completed` transitions, notifications, and optional enterprise infrastructure hardening (`MemoryStore` -> Redis, `HttpOnly` cookie auth, `passwordChangedAt`, replica-set transactions).

---

## 1. System Overview

ReserveHub follows a decoupled client-server MERN architecture inside a single monorepo (`client/` and `server/`), communicating over RESTful JSON APIs using `HS256` Bearer JWT authentication.

```text
+-------------------------+       HTTP/JSON (Axios)       +------------------------+       Mongoose        +-------------------+
|    React + Vite SPA     | <---------------------------> |  Express.js v5 API     | <-------------------> |   Local MongoDB   |
| (Plain CSS, Router)     |  CORS + Bearer JWT (HS256)    | (Routes/Services/Auth) |                       |   (reservehub)    |
+-------------------------+                               +------------------------+                       +-------------------+
```

---

## 2. Frontend Architecture (`client/`) *(Implemented in Phases 1 & 7)*

The frontend is a Single-Page Application (SPA) built with React `19`, Vite (configured on strict port `5173` via `strictPort: true`), Plain CSS (CSS variables, Flexbox, Grid), React Router (`react-router-dom`), Axios, and Lucide React.

### Directory & Module Organization
- **`src/styles/`**: `variables.css` defines the navy/purple/white theme (`--color-navy: #201a3d`, `--color-sidebar: #241d45`, `--color-primary: #5738a8`, `--color-primary-hover: #472b91`, `--color-lavender: #ede9fc`, `--color-bg: #f8f8fc`, `--color-surface: #ffffff`, `--color-text: #17152b`, `--color-text-muted: #6b7280`, `--color-border: #ddddea`, semantic status colors, typography scale, spacing scale, radii, shadows, and `--sidebar-width: 260px`); `global.css` provides base resets, focus rings, `.card`, `.page-header`, button variants (`.btn-primary`, `.btn-outline`, `.btn-secondary`, `.btn-danger`, `.btn-danger-outline`), form primitives, and layout utilities.
- **`src/assets/resources/`**: Contains 8 category `.jpg` photographs (`auditorium.jpg`, `classroom.jpg`, `equipment.jpg`, `laboratory.jpg`, `meeting-room.jpg`, `other.jpg`, `seminar-hall.jpg`, `study-room.jpg`) plus `conference-room.svg` fallback vector graphic mapped via `src/utils/resourceMeta.js`.
- **`src/components/illustrations/`**: Custom inline SVGs matching the visual theme (`HeroCalendarIllustration.jsx`, `AuthWaves.jsx`).
- **`src/components/common/`**: Reusable primitives (`AlertBanner.jsx`, `ConfirmDialog.jsx`, `EmptyState.jsx`, `LoadingSpinner.jsx`, `StatCard.jsx`, `StatusBadge.jsx`) styled via `Common.css`.
- **`src/components/layout/`**: `Navbar.jsx` (public header links) and `Sidebar.jsx` (role-aware navigation links, user identity badge, mobile drawer toggle/close) with `Navbar.css` / `Sidebar.css`.
- **`src/components/resources/`**: `ResourceCard.jsx` (active `Book Now` link or disabled `Unavailable` button when `!resource.isActive`) and `ResourceFormModal.jsx` (create/edit modal with client-side integer capacity and description length checks).
- **`src/components/routing/`**: `GuestRoute.jsx`, `ProtectedRoute.jsx`, and `RoleRoute.jsx` enforcing unauthenticated vs authenticated and role-restricted navigation (`getDefaultRouteForRole`).
- **`src/context/` & `src/hooks/`**: Separated cleanly into `authContext.js`, `AuthProvider.jsx`, and `useAuth.js` to satisfy `oxlint` fast-refresh/hook lint rules.
- **`src/layouts/`**: `AuthLayout.jsx` (centered auth shell with `AuthWaves` background) and `DashboardLayout.jsx` (responsive persistent desktop sidebar + mobile drawer topbar at smaller viewports).
- **`src/services/`**:
  - `apiClient.js`: Configures Axios `baseURL` from `import.meta.env.VITE_API_URL || 'http://localhost:5000/api'`, injects `Authorization: Bearer <token>` from `localStorage` (`TOKEN_STORAGE_KEY = 'reservehub_token'`), and invokes `onUnauthorizedHandler` on HTTP `401` for non-credential endpoints.
  - `authService.js`, `adminUserService.js`, `resourceService.js`, `bookingService.js`: Typed REST wrappers matching Phase 3–6 backend contracts (e.g., omitting `isActive` from `PATCH /resources/:id` and using `PATCH /resources/:id/status`; stripping `all` query filters and blank optional notes/rejection reasons).
- **`src/utils/`**:
  - `dateTime.js`: `getTodayIstDateString`, `formatIstDate`, `formatIstTimeSlot`, and `isBookingCancellable` implemented using fixed `Asia/Kolkata` (`UTC+05:30`) calculation and `Intl.DateTimeFormat(..., { timeZone: 'Asia/Kolkata' })`.
  - `errorUtils.js`: `extractErrorMessage` and `extractFieldErrors` safely surfacing backend `errors[]`/`message` payloads or `ERR_NETWORK` messages.
  - `resourceMeta.js`: Maps backend category keys to human labels and category imagery (`conference-room.svg` fallback for `conference-room`).
- **`src/pages/`**: Route pages (`LandingPage`, `LoginPage`, `RegisterPage`, `UserDashboardPage`, `ResourcesPage`, `ResourceBookingPage`, `MyBookingsPage`, `AdminDashboardPage`, `AdminUsersPage`, `AdminResourcesPage`, `AdminBookingsPage`, `NotFoundPage`) with co-located plain CSS (`AuthPages.css`, `BookingPage.css`, `Dashboard.css`, `LandingPage.css`, `Resources.css`, `TablePages.css`, `AdminPages.css`).

### Client Authentication, Routing & Workflows
- **Session Restoration Flow:** On startup, `AuthProvider` initializes `isInitializing` when a stored JWT exists, calls `GET /api/auth/me` with `isMounted` guard, stores the verified DB-backed user in context, or clears `localStorage` via `clearSession` on verification failure. Route guards render a loading spinner while `isInitializing` is true to prevent premature redirects.
- **User Booking Workflow:** Faculty and club heads browse active resources (`/resources`), filter by category or client-side search, view simplified personal dashboards (`/dashboard` with stats cards positioned directly above `Recent Bookings` and `Browse Resources` retained in empty states), inspect live 12-slot IST availability on `/resources/:id/book` (disabled `Past` and `Booked` states vs selectable `Available` slots), select one or multiple consecutive open 1-hour slots with inline non-consecutive prevention and live `Start Time` / `End Time` / `Total Duration` summaries (`ResourceBookingPage.jsx`, `dateTime.js`), submit combined range requests (`POST /api/bookings`), track `Admin note` feedback on `/my-bookings`, and cancel future `pending`/`approved` bookings with confirmation dialogs.
- **Admin Management Workflow:** Admins review pending user/booking queues on `/admin/dashboard` (retaining Admin `Quick Actions`), filter and approve/reject pending `faculty`/`club_head` accounts (`/admin/users`, refreshing stale rows on error via `{ preserveError: true }`), inspect read-only detail modals (**User Account Details** and **Booking Request Details**) closed via the top-right `×`, backdrop click, or `Escape` key without redundant bottom `Close` buttons, create/edit/toggle resource availability (`/admin/resources`), and review booking requests (`/admin/bookings` — including independent non-blocking resource-filter warning/retry alerts and visible `409 Conflict` banners preserved on list refresh). Similarly, `/my-bookings` refreshes booking rows on failed cancellation while keeping the `error` banner visible, and `/register` aligns input `maxLength` bounds (`100`/`50`/`100`/`100`) with backend validation.
- **Assessment Security Trade-off (`F4`):** Storing JWT Bearer tokens in `localStorage` is retained as an explicit SPA assessment trade-off (noted in `AuthProvider.jsx`) rather than migrating backend CORS/auth to `HttpOnly` cookies; production deployments should prefer `HttpOnly` cookies + CSRF protection or short-lived access tokens.
- **Responsive Design & Verification:** Tested across desktop (`1280x800`) and mobile (`390x844`) viewports with responsive grids, scrollable `.table-wrapper` containers, mobile sidebar drawer navigation, and clean `oxlint` (`0` warnings, `0` errors across `43` files) and `vite build` output.

---

## 3. Backend Architecture (`server/`)

The backend uses Node.js and Express.js v5 with ES Modules (`"type": "module"`).

### Startup & Configuration Flow *(Implemented)*

1. **`config/env.js`**:
   - Loads `server/.env` via `dotenv.config({ path: ..., quiet: true })`.
   - Validates `MONGO_URI` (required non-empty string), `PORT` (integer `1–65535`, default `5000`), `NODE_ENV` (default `'development'`), `CLIENT_URL` (required explicit HTTP/HTTPS origin without wildcards, paths, queries, or credentials when `NODE_ENV=production`; defaults to `'http://localhost:5173'` otherwise), `JWT_SECRET` (required, `>= 32` UTF-8 bytes in all environments), and `JWT_EXPIRES_IN` (defaults to `'1d'`; positive duration string or positive numeric seconds converted to `Number`).
   - Fails fast with exit code `1` and safe error messages (no secret values logged) on invalid configuration; exports a frozen `env` object.
2. **`config/db.js`**:
   - `connectDB()` connects via `mongoose.connect(env.mongoUri)`, logs the connected database name, masks any URI credentials in connection errors, logs the sanitized message, and **rethrows** errors so callers control cleanup and exit behavior.
3. **`server.js`**:
   - Imports `env`, `app`, `connectDB`, `User`, `Resource`, `Booking`, and `backfillLegacyBookingSlotStarts`.
   - Inside `startServer()`, awaits `connectDB()`, explicitly awaits `Promise.all([User.init(), Resource.init(), Booking.init()])` so unique, partial unique, and multikey `slotStarts` MongoDB indexes exist before serving requests, runs idempotent `backfillLegacyBookingSlotStarts()` so legacy single-hour records without `slotStarts` participate in overlap protection, starts `app.listen(env.port)` only after initialization succeeds, and catches startup/index errors to exit with code `1`.
4. **`app.js` & Security Middleware (`Phase 8`):**
   - Exports `createApp(options = {})` (and default `createApp()`), disabling `x-powered-by` and keeping Express `trust proxy` at its default (`false`).
   - Registers middleware in order:
     1. `app.disable('x-powered-by')` & `helmet()` (standard browser security headers including default CSP, `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`)
     2. `cors({ origin: env.clientUrl })` (without cookie `credentials`, matching Bearer JWT auth)
     3. `express.json({ limit: '16kb' })`
     4. `GET /api/health`
     5. `app.use('/api/auth', createAuthRouter(options.authRateLimit))` (applies `express-rate-limit` `10`/IP/`15m` on `/login` and `5`/IP/`15m` on `/register` with standard `RateLimit-*` headers and `429` JSON; uses `1000` headroom when `NODE_ENV=test` unless overridden)
     6. `app.use('/api/admin/users', adminUserRoutes)`
     7. `app.use('/api/resources', resourceRoutes)` (includes `GET /:id/availability`)
     8. `app.use('/api/bookings', bookingRoutes)`
     9. `notFound` (`404`)
     10. `errorHandler` (`413` payload-too-large handling, `400`, `409`, `500` last)

### Implemented Backend Layers (`server/`)

- **`validators/`**:
  - `authValidator.js`: `validateRegister` and `validateLogin` enforce plain-object payloads, strict `typeof === 'string'` type checks (blocking NoSQL operator objects), email format/normalization, password length (`8` chars min to `72` UTF-8 bytes max), explicit field allowlisting, public `admin` registration blocking (`403`), and rejection of client-supplied administrative fields (`403`).
  - `adminUserValidator.js`: `validateUserIdParam`, `validateListUsersQuery`, `validateApproveUser`, and `validateRejectUser` validate MongoDB `ObjectId` parameters, allowlisted query params (`approvalStatus`, `role` in `['faculty', 'club_head']`), optional `rejectionReason` (`1–500` chars), and strictly reject unexpected query or body fields (`400`).
  - `resourceValidator.js`: `validateResourceIdParam`, `validateListResourcesQuery`, `validateCreateResource`, `validateUpdateResource`, and `validateUpdateResourceStatus` enforce `ObjectId` format (`400`), allowlisted query/body keys (`400`), duplicate/array/object-shaped query rejection (`400`), non-admin `isActive` query restriction (`403`), integer `capacity >= 1`, `RESOURCE_CATEGORIES` enum values, and strict boolean `isActive` payloads (`400`).
  - `bookingValidator.js`: `validateBookingIdParam`, `validateAvailabilityQuery`, `validateCreateBooking`, `validateListMyBookingsQuery`, `validateListAllBookingsQuery`, `validateReviewBooking`, and `validateCancelBooking` enforce `ObjectId` params (`400`), allowlisted query/body fields (`400`), duplicate/array/non-string query rejection (`400`), `YYYY-MM-DD` calendar validity, strict ISO-8601 offset timestamps, `Asia/Kolkata` 1-hour slot alignment (`08:00–20:00` IST) + future checks (`400`), trimmed `purpose` (`1–500` chars), and optional `adminNote` (`1–500` chars).
- **`utils/slotTime.js`**: Provides `BOOKING_TIMEZONE` (`'Asia/Kolkata'`), `OPERATING_START_HOUR` (`8`), `OPERATING_END_HOUR` (`20`), `isValidCalendarDate`, `parseIstDateString`, `getIstDateString`, `parseStrictIsoTimestamp`, `validateIstOneHourSlot`, `getIstOperatingDayBounds`, and `buildDailySlots` (12 daily slots).
- **`services/`**:
  - `authService.js`: Implements `registerUser`, `loginUser`, and `sanitizeUser`.
  - `adminUserService.js`: Implements `listManagedUsers`, `getManagedUserById`, `approveUserAccount`, `rejectUserAccount`, and `formatManagedUser` (returning `reviewedBy` as admin ID string only and excluding `password`).
  - `resourceService.js`: Implements `listResources`, `getResourceById`, `createResource`, `updateResource`, `updateResourceStatus`, and `formatResource`, scoping non-admin queries to `isActive: true` in MongoDB and executing atomic `findByIdAndUpdate` mutations with `runValidators: true`.
  - `bookingService.js`: Implements `getResourceAvailability`, `createBookingRequest`, `listMyBookings`, `listAllBookings`, `getBookingById`, `approveBooking`, `rejectBooking`, `cancelBooking`, and `formatBooking` (safely projecting `userId`/`resourceId`/`reviewedBy` without `password`), atomic `findOneAndUpdate` transitions, and `11000` -> `409` duplicate-key mapping.
- **`controllers/`**: `authController.js` (`register`, `login`, `getMe`), `adminUserController.js` (`getUsers`, `getUserById`, `approveUser`, `rejectUser`), `resourceController.js` (`getResources`, `getResourceById`, `createResource`, `updateResource`, `updateResourceStatus`), and `bookingController.js` (`getResourceAvailability`, `createBooking`, `getMyBookings`, `getAllBookings`, `getBookingById`, `approveBooking`, `rejectBooking`, `cancelBooking`).
- **`routes/`**: `authRoutes.js` (`/api/auth`), `adminUserRoutes.js` (`/api/admin/users`), `resourceRoutes.js` (`/api/resources`), and `bookingRoutes.js` (`/api/bookings`).
- **`middleware/authMiddleware.js`**: Implements `protect` and `authorizeRoles(...roles)`.
- **`middleware/rateLimitMiddleware.js`:** Implements `createAuthLimiters()` (`loginLimiter` `10/15m`, `registerLimiter` `5/15m`, `standardHeaders: true`, `legacyHeaders: false`, HTTP `429` JSON `{ success: false, message }`).
- **`middleware/errorMiddleware.js` & `utils/AppError.js`:** Implements `AppError`, `notFound`, and centralized `errorHandler` (including HTTP `413` JSON for `>16kb` request bodies).
- **`scripts/seed.js` & `scripts/seedAdmin.js`**: Idempotent resource seeding and CLI admin provisioning.

### Authentication & Authorization Flow *(Implemented in Phase 3)*

1. **Password Hashing:**
   - Explicit hashing is performed in `authService.js` (`registerUser`) and `seedAdmin.js` using `bcryptjs` with `10` salt rounds (`User.js` has no `pre('save')` hook in Phase 3; `password` uses `select: false`).
   - Passwords must be at least `8` characters and at most `72` UTF-8 bytes (`Buffer.byteLength`) to match bcrypt's input limit.
2. **Registration (`POST /api/auth/register`):**
   - Permits only `faculty` and `club_head`. Forces `approvalStatus: 'pending'`, omits `clubName` for `faculty`, handles duplicate emails (`409` pre-check and MongoDB `11000` race recovery), and issues no JWT.
3. **Login & Account Approval Enforcement (`POST /api/auth/login`):**
   - Compares password using `bcryptjs.compare` (running a dummy hash comparison if the user is missing) and returns generic `401 Invalid email or password` on mismatch.
   - After credential verification succeeds, enforces `approvalStatus === 'approved'`; returns `403` for `'pending'` or `'rejected'` accounts.
   - Signs JWT with `{ sub: user._id.toString(), role: user.role }`, `env.jwtSecret`, `algorithm: 'HS256'`, and `expiresIn: env.jwtExpiresIn`.
4. **JWT Verification (`protect` in `authMiddleware.js`):**
   - Extracts token from `Authorization` header using a case-insensitive `Bearer` scheme comparison.
   - Verifies token with `jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] })`, catching expired (`401`) and invalid (`401`) tokens.
   - Requires a valid positive finite numeric `exp` claim (`401` if absent/invalid) and a valid MongoDB `ObjectId` in `decoded.sub`.
   - Queries the live user from MongoDB (excluding `password`), returns `401` if deleted, returns `403` if `approvalStatus !== 'approved'`, and attaches sanitized user context (sourced from MongoDB rather than trusting JWT claims) to `req.user`.
5. **Role-Based Authorization (`authorizeRoles(...roles)`):**
   - Validates permitted roles (`'club_head'`, `'faculty'`, `'admin'`) at middleware configuration time.
   - Checks `req.user` (`401` if unauthenticated), enforces `req.user.approvalStatus === 'approved'` (`403` defense-in-depth check), and verifies `roles.includes(req.user.role)` (`403` otherwise).
6. **Current User Profile (`GET /api/auth/me`):**
   - Protected by `protect`; returns `200` with `sanitizeUser(req.user)` excluding `password`, `_id`, and `__v`.
7. **Initial Admin Provisioning (`server/scripts/seedAdmin.js`):**
   - Reads `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` from environment variables (never hardcoded or required for normal server startup).
   - Creates `role: 'admin', approvalStatus: 'approved'` with `bcryptjs` (`10` salt rounds); skips cleanly if an approved admin already exists and refuses (`exit 1`) to promote non-admins or reactivate non-approved admins.

### Admin User Approval Management Flow *(Implemented in Phase 4)*

All `/api/admin/users` routes are wrapped in `protect` + `authorizeRoles('admin')`:

1. **Listing & Filtering (`GET /api/admin/users`):** Queries `role: filters.role || { $in: ['faculty', 'club_head'] }` sorted newest-first (`createdAt: -1`). Administrator accounts are excluded from results (`?role=admin` is rejected with `400`).
2. **Individual Inspection (`GET /api/admin/users/:id`):** Validates `ObjectId` (`400`), loads target user (`404` if missing), and rejects `admin` target accounts with `403 Forbidden`.
3. **Atomic Approval & Rejection (`PATCH /api/admin/users/:id/approve` & `.../reject`):**
   - Executes `User.findOneAndUpdate({ _id, role: { $in: ['faculty', 'club_head'] }, approvalStatus: 'pending' }, update, { returnDocument: 'after', runValidators: true })` so concurrent approve/reject requests resolve atomically without race conditions.
   - Records `reviewedBy` (administrator ID string in API responses), `reviewedAt` timestamp, and optional trimmed `rejectionReason` on rejection (unsetting `rejectionReason` on approval).
   - If `findOneAndUpdate` returns `null`, inspects the target user to return `404` (not found), `403` (`admin` target), or `409 Conflict` (specific message for already `approved` / already `rejected` state).
   - Approved accounts immediately gain access to `POST /api/auth/login` (`200`); rejected accounts are blocked (`403`).

### Resource Management Flow *(Implemented in Phase 5)*

All `/api/resources` routes require `protect`:

1. **Listing & Filtering (`GET /api/resources` — `admin`, `faculty`, `club_head`):**
   - Non-admins (`faculty`, `club_head`) always have `isActive: true` enforced in the MongoDB query; attempting `?isActive=true` or `?isActive=false` as a non-admin returns `403 Forbidden`.
   - Administrators view both active and inactive resources by default and may filter by `?category=...` and `?isActive=true|false`.
   - Duplicate query params, array/object-shaped queries, unknown query keys, and invalid categories return `400 Bad Request`.
2. **Resource Detail Lookup (`GET /api/resources/:id` — `admin`, `faculty`, `club_head`):**
   - Validates `ObjectId` (`400`). Non-admins query `{ _id, isActive: true }` so inactive or missing resources return `404 Resource not found`; admins query `{ _id }` and can view inactive resources (`200`).
3. **Create, Update & Status Toggles (`POST /api/resources`, `PATCH /api/resources/:id`, `PATCH /api/resources/:id/status` — `admin` only):**
   - Duplicate resource names remain allowed by design (`L1`). Permanent resource deletion is excluded.
   - `PATCH /api/resources/:id` rejects empty `{}` bodies and `isActive` (directing status changes to `PATCH /:id/status`) and runs atomic `findByIdAndUpdate` with `returnDocument: 'after'` and `runValidators: true`.
   - `PATCH /api/resources/:id/status` requires boolean `isActive` and performs atomic updates idempotently (redundant activation or deactivation returns `200 OK`).

### Booking Management & Availability Flow *(Implemented in Phase 6 + Multi-Slot Post-Review Update)*

All booking and availability endpoints require `protect`:

1. **Timezone, Operating Hours & Consecutive Ranges (`server/utils/slotTime.js`):**
   - Uses **`Asia/Kolkata`** (`UTC+05:30`) with exact-hour boundaries from **`08:00` to `20:00` IST** (`12` daily 1-hour slots: `08:00 - 09:00` through `19:00 - 20:00`).
   - `validateIstBookingRange(startTime, endTime)` permits single-hour (`1` hour) or consecutive multi-hour bookings (`endTime > startTime`, positive whole-hour duration within `08:00–20:00` on the same IST date) and exports `computeSlotStarts(startTime, endTime)` for hourly slot indexing.
   - Validates real calendar dates (rejecting impossible dates such as `2026-02-29`, `2026-02-30`, and `2026-04-31`) and strict ISO-8601 timestamps with explicit offsets, rejecting past dates or elapsed slots with `400 Bad Request`.
2. **Slot Availability (`GET /api/resources/:id/availability?date=YYYY-MM-DD` — `admin`, `faculty`, `club_head`):**
   - Non-admins receive `404 Resource not found` for missing or inactive resources; admins receive `404` if missing and `400 Resource is currently inactive` if inactive.
   - Queries `Booking` for `status: 'approved'` overlapping `[dayStart, dayEnd)` and checks interval overlap (`bookingStartMs < slotEndMs && bookingEndMs > slotStartMs`) across all 12 hourly windows so every covered hour of a multi-hour approved booking marks `isAvailable: false`. **`pending`** requests do **not** reserve slots. Elapsed slots on today's IST date have `isPast: true, isAvailable: false`.
3. **Request Submission & Overlap Conflict Guards (`POST /api/bookings` — `faculty` and `club_head` only; `admin` -> `403`):**
   - Enforces active resource (`404` if missing/inactive), interval overlap check against `approved` bookings (`409`), and forces `status: 'pending'` (rejecting client-supplied administrative fields with `400`).
   - Multiple different users may submit overlapping `pending` requests for open slots, while overlapping `pending` requests by the same user for the same resource are rejected with `409 Conflict` via both a service-level interval check (`startTime < endTime && endTime > startTime`) and the MongoDB multikey partial unique index `{ userId: 1, resourceId: 1, slotStarts: 1 }` (`status: 'pending'`).
4. **Viewing, Admin Approval/Rejection & Concurrency (`GET /api/bookings/my`, `GET /api/bookings`, `GET /api/bookings/:id`, `PATCH /api/bookings/:id/approve`, `PATCH /api/bookings/:id/reject`):**
   - All populated user projections strictly omit `password`. Non-admins viewing another user's booking ID receive `403 Forbidden`.
   - `approveBooking` verifies `status === 'pending'` (`409` otherwise), future `startTime` (`400` if past), `resource.isActive === true` (`409` if inactive), and no overlapping `approved` booking (`409`), then executes atomic `Booking.findOneAndUpdate({ _id, status: 'pending' }, { $set: { ..., slotStarts } })` with duplicate-key `11000` caught from `{ resourceId: 1, startTime: 1 }` and `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`) as `409 Conflict` — preventing concurrent races even between partially overlapping multi-hour ranges (e.g., `09:00–12:00` vs `10:00–12:00`).
   - `rejectBooking` atomically transitions `pending -> rejected`, storing `reviewedBy`, `reviewedAt`, and optional `adminNote`.
5. **Backward Compatibility for Legacy Single-Hour Documents (`backfillLegacyBookingSlotStarts`):**
   - Legacy documents created before `slotStarts` existed coexist safely with the partial unique indexes because those indexes require `slotStarts: { $exists: true }`.
   - `backfillLegacyBookingSlotStarts()` queries `{ slotStarts: { $exists: false } }` idempotently at startup after `Booking.init()` and sets `slotStarts` for valid whole-hour ranges (`<= 24h`) using conditional `updateOne`, ensuring pre-upgrade `approved` and `pending` records also participate in multikey concurrency protection without manual migration or modifying `reservehub` data destructively.
6. **Owner-Only Cancellation & Deactivation Behavior:** Booking owners (`faculty`, `club_head`, or `admin` for their own bookings) can cancel future `pending` or `approved` bookings (`PATCH /api/bookings/:id/cancel`), immediately freeing all covered slots if previously `approved`. Deactivating a resource (`PATCH /api/resources/:id/status`) preserves existing `pending` and `approved` bookings while `approveBooking` refuses `pending` approvals while inactive (`409`).

### Health API (`GET /api/health`) *(Implemented)*

- Inspects `mongoose.connection.readyState`:
  - **Connected (`readyState === 1`):** Returns HTTP `200` with `{ success: true, status: 'ok', message: 'ReserveHub API is running', database: 'connected', uptime, timestamp }`.
  - **Not Connected (`readyState !== 1`):** Returns HTTP `503` with `{ success: false, status: 'degraded', message: 'ReserveHub API is unavailable: database not connected', database, uptime, timestamp }`.
- Exposes no database credentials, connection strings, or hostnames.

### Centralized Error-Handling Architecture *(Implemented)*

- **`utils/AppError.js`**: Extends native `Error` with `statusCode`, `status` (`'fail'` or `'error'`), and `isOperational: true`.
- **`middleware/errorMiddleware.js`**:
  - `notFound`: Forwards unmatched routes (`404`) as `AppError` using `req.method` and `req.path` (without echoing query strings).
  - `errorHandler(err, req, res, next)`: Handles `res.headersSent` delegation, malformed JSON (`400`), Mongoose `ValidationError` (`400` with safe field errors), `CastError` (`400`), MongoDB duplicate-key `11000` (`409` with field names only), operational `AppError`, and unexpected `500` responses with credential-redacted server logs.

### Remaining Post-Assessment Production Hardening *(Deferred)*

- Production deployment (`Phase 9`), multi-instance rate-limit stores (`Redis`), `HttpOnly` cookie auth migration, and password-change token revocation (`passwordChangedAt`) remain deferred post-assessment enhancements.

---

## 4. Database Architecture (MongoDB + Mongoose)

### Implemented Schemas & Relationships (`server/models/`)

1. **`User` (`server/models/User.js`)**
   - `name`: `String`, required, trimmed, `minlength: 2`, `maxlength: 100`.
   - `email`: `String`, required, `unique: true`, `lowercase: true`, trimmed, regex-validated.
   - `password`: `String`, required, `select: false` *(hashed via `bcryptjs` in `authService.js` and `seedAdmin.js`)*.
   - `role`: `String`, required (no default), `enum: ['club_head', 'faculty', 'admin']`.
   - `approvalStatus`: `String`, `enum: ['pending', 'approved', 'rejected']`, `default: 'pending'`.
   - `institutionalId`: `String`, trimmed, `maxlength: 50`, required for `faculty` and `club_head`.
   - `department`: `String`, trimmed, `maxlength: 100`, required for `faculty` and `club_head`.
   - `clubName`: `String`, trimmed, `maxlength: 100`, required for `club_head` only.
   - Optional review fields: `reviewedBy` (`ObjectId` ref `'User'`), `reviewedAt` (`Date`), `rejectionReason` (`String`, trimmed, `maxlength: 500`).
   - `timestamps: true`.
   - **Indexes:** Unique `{ email: 1 }` and compound `{ approvalStatus: 1, role: 1 }`.

2. **`Resource` (`server/models/Resource.js`)**
   - Exports named `RESOURCE_CATEGORIES` constant alongside the default `Resource` model.
   - `name`: `String`, required, trimmed, `minlength: 2`, `maxlength: 100` *(not globally unique)*.
   - `description`: `String`, required, trimmed, `maxlength: 500`.
   - `category`: `String`, required, `enum: ['meeting-room', 'conference-room', 'study-room', 'laboratory', 'seminar-hall', 'auditorium', 'classroom', 'equipment', 'other']` *(9 categories; includes `study-room` for placement training; validation message derived directly from `RESOURCE_CATEGORIES`)*.
   - `capacity`: `Number`, required, `min: 1`, integer validated (`Number.isInteger`).
   - `isActive`: `Boolean`, `default: true`.
   - `timestamps: true`.
   - **Index:** Compound `{ category: 1, isActive: 1 }`.

3. **`Booking` (`server/models/Booking.js`)**
   - Exports named `BOOKING_STATUSES` constant alongside the default `Booking` model.
   - `userId`: `ObjectId` (`ref: 'User'`), required.
   - `resourceId`: `ObjectId` (`ref: 'Resource'`), required.
   - `startTime`: `Date`, required *(historical dates allowed at schema level; future-slot rules enforced in Phase 6 `slotTime.js` and `bookingService.js`)*.
   - `endTime`: `Date`, required, validated strictly `> startTime`.
   - `purpose`: `String`, required, non-empty after `trim: true`, `maxlength: 500`.
   - `status`: `String`, `enum: ['pending', 'approved', 'rejected', 'cancelled', 'completed']`, `default: 'pending'` *(only `'approved'` bookings block conflicting time slots)*.
   - Optional review fields: `reviewedBy` (`ObjectId` ref `'User'`), `reviewedAt` (`Date`), `adminNote` (`String`, trimmed, `maxlength: 500`).
   - `slotStarts`: `[Date]` (`default: undefined`, `select: false`), automatically populated by `pre('validate')` via `computeSlotStarts(startTime, endTime)` for valid whole-hour durations `<= 24` hours.
   - `timestamps: true`.
   - **Indexes (`6` schema indexes + `_id_`):** `{ resourceId: 1, status: 1, startTime: 1, endTime: 1 }`, `{ userId: 1, startTime: -1 }`, partial unique `{ resourceId: 1, startTime: 1 }` (`status: 'approved'`), partial unique `{ userId: 1, resourceId: 1, startTime: 1 }` (`status: 'pending'`), multikey partial unique `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`, `slotStarts: { $exists: true }`), and multikey partial unique `{ userId: 1, resourceId: 1, slotStarts: 1 }` (`status: 'pending'`, `slotStarts: { $exists: true }`).

### Database Seeding (`server/scripts/seed.js` & `server/scripts/seedAdmin.js`) *(Implemented)*

- `seed.js`: Idempotently seeds **15 sample `Resource` documents** (`14` active across all 9 categories, including `Quiet Study Room` and `Group Study Room` for placement training, plus `1` inactive `Maintenance Room`) matched by `(name, category)` without deleting or modifying existing records; refuses `NODE_ENV=production`.
- `seedAdmin.js`: Idempotently provisions the initial approved admin account via environment variables.

---

## 5. Automated Testing & Known Limitations

### Testing Architecture (`server/tests/`) *(Implemented)*

- Built with `node:test`, `node:assert/strict`, and native `fetch` (zero external test dependencies), executed sequentially (`--test-concurrency=1`) via `npm test`:
  - `user.model.test.js` (`10` tests), `resource.model.test.js` (`6` tests), `booking.model.test.js` (`11` tests): In-memory schema validation and metadata/index checks.
  - `env.test.js` (`5` tests): `JWT_SECRET`, `JWT_EXPIRES_IN` (including numeric-seconds conversion), `CLIENT_URL`, and `MONGO_URI` startup validation.
  - `api.test.js` (`7` tests): Health endpoint (`503` disconnected, `200` connected), CORS headers, `404` route handling, `400` malformed JSON, and an isolated harness verifying `AppError` (`409`) and safe `500` responses.
  - `db.integration.test.js` (`6` tests): Persistence, `password` exclusion, reference population, index creation (including multikey `slotStarts` partial unique indexes), duplicate-key `11000` rejection across emails and partially overlapping multi-hour bookings, and idempotent legacy `slotStarts` backfill verification against `reservehub_test`.
  - `auth.register.test.js` (`6` tests): Public registration, bcrypt hashing, duplicate/concurrent rejection, admin/role blocking, and administrative field manipulation prevention.
  - `auth.login.test.js` (`6` tests): Approved login, `HS256` JWT verification, generic `401`, `pending`/`rejected` `403`, and invalid inputs.
  - `auth.middleware.test.js` (`8` tests): `protect` & `authorizeRoles`, case-insensitive `Bearer` schemes, mandatory `exp` check, deleted/unapproved users, spoofed JWT role rejection, and `approvalStatus` defense-in-depth inside `authorizeRoles`.
  - `auth.me.test.js` (`2` tests): Authenticated `GET /api/auth/me` profile retrieval, sensitive field exclusion, and unauthenticated/revoked-approval checks.
  - `seedAdmin.test.js` (`4` tests): CLI admin provisioning, idempotency, refusal to promote/reactivate, and env credential validation.
  - `admin.users.test.js` (`8` tests): Admin-only RBAC, listing/filtering (`faculty`/`club_head`), admin exclusion, detail lookup, approve + post-approval login/`/api/auth/me`, reject (with/without `rejectionReason`) + blocked login, unexpected field rejection (`400`), `409` invalid/repeated transitions, and concurrent approve/reject atomicity (`200` + `409`).
  - `resources.test.js` (`8` tests): RBAC across `/api/resources`, active-only non-admin listing vs. admin active+inactive listing, `category` and admin-only `isActive` filtering (`403` for non-admins), duplicate/malformed query rejection (`400`), non-admin `404` on inactive `:id`, creation/update validation, idempotent `PATCH /:id/status`, and DB integrity after failed/unauthorized writes.
  - `bookings.test.js` (`10` tests): RBAC across availability & `/api/bookings`, 12 IST slots (`08:00–20:00`), pending non-blocking vs. approved blocking availability, inactive resource handling (`404`/`400`), calendar/slot/operating-hours/future-slot validation, multi-user pending allowed vs. concurrent same-user duplicate pending rejected (`409`), atomic concurrent approvals (`200` + `409`), consecutive multi-hour booking workflows (overlapping pending/approval conflicts, availability blocking across all hours, rejection, and cancel restoring all slots), and backward compatibility with legacy single-hour documents lacking `slotStarts`.
  - `security.test.js` (`5` tests): Login (`10/15m`) & independent registration (`5/15m`) rate limits (`429` JSON, `RateLimit-*` headers, no `X-RateLimit-*`), unaffected non-auth routes, spawned `NODE_ENV=production` limit verification with `trust proxy: false`, Helmet security headers + disabled `X-Powered-By` + CORS preservation, and HTTP `413` JSON on `>16kb` payloads.
- **Latest Backend Automated Result:** **102 passed, 0 failed, 0 skipped** across **15 suites** (isolated `reservehub_test` DB); **`npm audit --omit=dev`: `0` vulnerabilities**; **Legacy DB Upgrade Simulation (`reservehub_legacy_sim`):** `7` total collection indexes, idempotent backfill pass 1 (`updated: 2`) / pass 2 (`scanned: 0`), and `11000` multi-hour overlap rejection verified.
- **Post-Review Browser E2E Verification (`reservehub_review_verify`):** **6/6 scenario groups passed** (simplified `UserDashboardPage`, non-consecutive slot warning & 1-hour booking, 3-hour consecutive selection & summary, club head overlapping pending request, admin modal `×`/`Escape` dismissal without bottom `Close` buttons + `409` overlap conflict, and multi-hour cancel releasing all slots) with `0` console errors and `0` unexpected `5xx`/`4xx` errors.
- **Phase 8.6 Smoke E2E Verification (`reservehub_phase8_smoke_verify`):** **8/8 smoke scenarios passed** (registration/approval, approved login, admin resource CRUD/toggle, catalog/IST slots, booking request, admin approval, user cancel, and logout/protected route access) with `0` console or uncaught page errors; `reservehub` dev database confirmed intact (`4` users, `16` resources, `1` booking).
- **Phase 7.9 Browser E2E Verification (`reservehub_phase7_e2e_verify`):** **46/46 scenarios passed** (`44` via genuine live backend interactions and `2` controlled proxy fixtures — Scenario `39` inactive `ResourceCard` rendering and Scenario `40` `/admin/bookings` resource-filter warning/Retry recovery) across desktop (`1280x800`) and mobile (`390x844`) viewports with `0` browser console errors and `0` uncaught page errors.
- **Phase 6 Live HTTP E2E & MongoDB Verification (`reservehub_e2e_verify`):** **16/16 live HTTP scenarios passed** via native `fetch` against a running `node server.js` instance on isolated `reservehub_e2e_verify`.
- **Frontend Verification:** `oxlint` (`0 warnings, 0 errors` across `43` files) and `vite build` (`2339` modules transformed in `4.55s`) passed cleanly.
- **Manual Verification:** First **2 manual Postman checks** (resource availability and faculty booking creation) passed during Phase 6 manual walkthroughs. *(Earlier, 8 manual Postman groups + Compass verified Phase 5, 8 manual Postman checks + Compass verified Phase 4, and 10 manual Postman checks verified Phase 3 endpoints.)*

### Known Limitations & Deferred Production Hardening

- **Single-Instance In-Memory Rate-Limit Store (`Activity 8 F2`):** Auth limiters use `express-rate-limit`'s default `MemoryStore`, so counters reset on server restarts and are not shared across multiple server instances (`Redis` excluded for assessment scope).
- **Global 16 KB JSON Payload Limit (`Activity 8 F1`):** Enforced globally across JSON routes; all valid ReserveHub inputs (`<= 500` chars) stay under `1.5 KB`.
- **Dev-Only Dependency Advisories:** Production runtime dependencies have **`0` vulnerabilities** (`npm audit --omit=dev`); `npm audit` reports `2` moderate `minimatch` advisories solely inside devDependency `nodemon`.
- **JWT Client Storage (`Activity 7 F4`):** Bearer tokens are persisted in `localStorage` (`reservehub_token`) for this assessment SPA phase; production hardening should migrate to `HttpOnly` cookies with CSRF protection.
- **Cross-Collection Concurrency Window (Standalone MongoDB):** Standalone local MongoDB does not support multi-document replica-set transactions, leaving a narrow race window between verifying `resource.isActive` in `resources` and updating `Booking` in `bookings` if a resource is deactivated concurrently during booking approval.
- **Automatic Booking Completion (Deferred):** Automatic background transitions of elapsed `approved` bookings to `completed` (cron/scheduled jobs) and notifications are deferred.
- **Password-Change Token Revocation (Deferred):** JWT invalidation upon password change (`passwordChangedAt` / `tokenVersion`) is deferred to production hardening (no password-change endpoint exists).
- **Resource Media Fallback:** `conference-room.svg` serves as the local SVG vector fallback for `conference-room` resources while the remaining 8 categories use `.jpg` photography.
- **Local MongoDB Prerequisite:** Integration tests require MongoDB running on `127.0.0.1:27017` and temporarily create/drop `reservehub_test`.

---

## 6. CodeZero Reviews & Hardening Summary

- **Activity 1 ([docs/code0-experience.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/code0-experience.md), [docs/evidence/activity-01-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-01-review.md)):** Implemented `H3`, `M7`, and `M8` (`env.js` production `CLIENT_URL` validation and `db.js` error propagation).
- **Activity 2 ([docs/activity-02-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/activity-02-review.md)):** Verified follow-up findings (`C1`, `H3`, `H4`, `M3`, `M4`, `M10`) and implemented accepted fix `M4` in `Resource.js`.
- **Activity 3 ([docs/evidence/activity-03-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-03-review.md)):** Phase 3 conditional-pass review (no Critical/High findings); implemented 3 targeted fixes in `authMiddleware.js` (`authorizeRoles` `approvalStatus` check, mandatory JWT `exp` claim validation, case-insensitive `Bearer` scheme) alongside Antigravity supplementary verification of previously uninspected Phase 3 files.
- **Activity 4 ([docs/evidence/activity-04-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-04-review.md)):** Phase 4 review; initial broad review stopped incomplete with repetitive output after ~50,000 tokens (`6m 15s`), while a subsequent focused review reported `F1`–`F3` (all verified by Antigravity as already implemented or false positives, requiring no code changes).
- **Activity 5 ([docs/reviews/activity-05-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-05-review.md)):** Phase 5 CodeZero review (`0` Critical, `0` High, `0` Medium, `2` Low); `L1` (duplicate resource names allowed) retained by design and `L2` (`AppError` status calculation) deferred; zero source code fixes required.
- **Activity 6 ([docs/reviews/activity-06-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-06-review.md)):** Phase 6 CodeZero review (`11` findings: `7` false positives, `2` intentional design decisions, `2` confirmed defects `F5` and `F6`); added `{ userId: 1, resourceId: 1, startTime: 1 }` partial unique pending index (`Booking.js` + `11000` -> `409` in `bookingService.js`) and explicit `Promise.all([User.init(), Resource.init(), Booking.init()])` startup initialization (`server.js`).
- **Activity 7 ([docs/reviews/activity-07-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-07-review.md)):** Phase 7 CodeZero frontend review (`0` Critical, `0` High, `1` Medium, `4` Low); accepted fixes `F1` (disabled `Unavailable` CTA for inactive `ResourceCard`) and `F2` (non-blocking warning banner with `Retry` in `AdminBookingsPage.jsx`) implemented, `F3` & `F5` rejected, and `F4` (`localStorage` JWT trade-off) deferred.
- **Activity 8 ([docs/reviews/activity-08-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-08-review.md)):** Phase 8 CodeZero review (`0` Critical, `0` High, `2` Medium, `6` Low); independent verification rejected `F3` (false CSP claim against `helmet@9.0.0`), `F4` (removing `env.nodeEnv === 'test'` would break `auth.register.test.js`), and `F5`, confirmed `F6`–`F8`, deferred `F1` (`16kb` global body limit) and `F2` (single-instance `MemoryStore`), and required zero additional code changes.

---

## 7. User Roles, Approval & Booking Workflow

### User Roles & Permissions Matrix

| Capability | Faculty (`faculty`, approved) | Club Head (`club_head`, approved) | Administrator (`admin`) |
| --- | --- | --- | --- |
| Register publicly (`pending` until approved) *(Implemented)* | Yes | Yes | No |
| Login & view `/api/auth/me` *(Implemented)* | Yes (approved only) | Yes (approved only) | Yes |
| Approve / reject user registrations *(Implemented)* | No | No | Yes |
| Browse active resources *(Implemented)* | Yes | Yes | Yes |
| Check slot availability *(Implemented)* | Yes | Yes | Yes |
| Submit booking requests (with required `purpose`) *(Implemented)* | Yes (direct to `admin`) | Yes (direct to `admin`) | No (`403`) |
| View own booking history & cancel own bookings *(Implemented)* | Yes | Yes | Yes |
| Create / update / activate / deactivate resources *(Implemented)* | No | No | Yes |
| View all booking requests & approve / reject them *(Implemented)* | No | No | Yes |
| Cancel other users' bookings *(Blocked by Design — `403`)* | No | No | No |

### Consecutive Slot Request & Single-Level Approval Workflow *(Implemented — Phase 6 + Post-Review Update)*

1. **Timezone & Operating Hours:** All booking dates, hourly slots (`08:00–20:00` IST, `12` daily slots), single-day consecutive multi-hour ranges, and past-slot validations use **`Asia/Kolkata`** (`UTC+05:30`).
2. **Resource & Availability Check:** Approved users fetch daily slot availability (`GET /api/resources/:id/availability?date=YYYY-MM-DD`). Only **`approved`** bookings set `isAvailable: false` across every covered hour; **`pending`** requests do **not** reserve resources.
3. **Request Submission:** Approved `faculty` or `club_head` selects one or multiple consecutive open future 1-hour slots (`ResourceBookingPage` displays Start Time, End Time, and Total Duration while blocking non-consecutive clicks), provides a required `purpose`, and submits `POST /api/bookings` directly to the `admin` (stored as `status: 'pending'`). Overlapping pending requests from the same user are blocked (`409`) by service and DB partial unique index guards (`{ userId: 1, resourceId: 1, slotStarts: 1 }`).
4. **Admin Review & Concurrency-Safe Conflict Prevention:** The `admin` atomically marks `pending` requests `approved` or `rejected`. Before approving, `bookingService` verifies future slot, `resource.isActive === true`, and no overlapping `approved` booking; the partial unique indexes on `{ resourceId: 1, startTime: 1 }` and `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`) reject concurrent conflicting single-hour or multi-hour approvals with **HTTP `409 Conflict`**.
5. **Availability Refresh & Self-Cancellation:** Updated slot availability reflects live database state whenever clients fetch availability. Booking owners (`faculty`, `club_head`, or `admin` for their own bookings) can cancel future `pending` or `approved` bookings (`status: 'cancelled'`), immediately freeing all covered slots of an approved booking.

---

## 8. Development Roadmap

- **Phases 1–8 (Complete & Verified):** Foundation, environment/DB setup, revised models, centralized error handling, 15-resource & admin seeders, authentication & RBAC APIs, admin user approval management APIs, resource management APIs, booking & slot availability APIs, complete React + Plain CSS frontend & integration, Phase 8 security & integration hardening (`express-rate-limit`, `helmet`, `16kb` JSON limit + `413`, error-path refreshes, registration `maxLength` parity), 99/99 backend tests, 0 prod vulnerabilities, and 8/8 Phase 8.6 smoke scenarios.
- **Phase 9:** Deployment
- **Phase 10:** Documentation and final submission
