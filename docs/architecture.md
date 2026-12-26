# ReserveHub Architecture

This document describes the architecture for **ReserveHub**, a **college resource reservation and approval management system**, covering completed Phases 1–9.5, Phase 9.7, and Enhancement Phases 1–3 implementation and final verification.

> **Implementation Scope:**
> - **Implemented & Verified (Phases 1–9.5, 9.7 & Enhancement Phases 1–3):** Complete React + Vite plain-CSS SPA frontend (`client/`) including the Admin Analytics Dashboard (`AdminDashboardPage`), Daily + Weekly Resource Availability Calendar (`ResourceBookingPage`), Smart Alternative Slot Suggestions with conflict recovery, **Admin Booking CSV Export**, **Forgot Password / Reset Password**, and **Role-Based In-App Notification Center** (`NotificationBell` in `DashboardLayout`); centralized environment & JWT validation (`server/config/env.js`); Mongoose connection (`server/config/db.js`); startup index initialization (`User`, `Resource`, `Booking`, `Notification`) + legacy backfill + server orchestration (`server/server.js`); Express 5 app (`helmet`, `X-Powered-By` disabled, `16kb` JSON limit, `GET /api/health`); authentication rate limiting (`server/middleware/rateLimitMiddleware.js`); `User`/`Resource`/`Booking`/`Notification` models (`server/models/`); centralized error handling (`AppError`, `errorMiddleware` with `413` handling); idempotent 15-resource & admin CLI seeders; all REST APIs including `/api/admin/analytics`, `/api/admin/bookings/export`, `/api/resources/:id/availability*`, and `/api/notifications*`; enforced `1–8` consecutive hour booking limit across frontend & backend; **135/135 automated backend tests across 21 suites**; **`0` `oxlint` warnings/errors across `48` files**; **`0` production dependency vulnerabilities** (`server/` and `client/`); both local Windows **Mailpit** and live **Gmail SMTP** (`smtp.gmail.com:465`) verification; and isolated live Chrome browser E2E verification (`reservehub_phase3_4_notify_verify`).
> - **Intentionally Skipped / Deferred:** Live cloud deployment, dedicated domain-authenticated production transactional email relay (SPF/DKIM/DMARC; verified with local Mailpit and Gmail SMTP), large-scale CSV cursor streaming/export indexes, automatic past-booking `completed` status transitions, WebSocket/SSE push or booking email/push notifications, and optional multi-instance hardening (`MemoryStore` -> Redis, `HttpOnly` cookie auth, replica-set transactions).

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
- **`src/components/layout/`**: `Navbar.jsx` (public header links), `Sidebar.jsx` (role-aware navigation links, user identity badge, mobile drawer toggle/close), and `NotificationBell.jsx` (bell button, capped `99+` unread badge, dropdown panel, pagination footer, empty/loading/error states, mark-one/mark-all controls, Escape/outside-click dismissal) with `Navbar.css`, `Sidebar.css`, and `NotificationBell.css`.
- **`src/components/resources/`**: `ResourceCard.jsx` (active `Book Now` link or disabled `Unavailable` button when `!resource.isActive`) and `ResourceFormModal.jsx` (create/edit modal with client-side integer capacity and description length checks).
- **`src/components/routing/`**: `GuestRoute.jsx`, `ProtectedRoute.jsx`, and `RoleRoute.jsx` enforcing unauthenticated vs authenticated and role-restricted navigation (`getDefaultRouteForRole`).
- **`src/context/` & `src/hooks/`**: Separated cleanly into `authContext.js`, `AuthProvider.jsx`, and `useAuth.js` to satisfy `oxlint` fast-refresh/hook lint rules.
- **`src/layouts/`**: `AuthLayout.jsx` (centered auth shell with `AuthWaves` background) and `DashboardLayout.jsx` / `DashboardLayout.css` (responsive persistent desktop sidebar, top header bar `.dashboard-top-bar` hosting `{user?.id && <NotificationBell key={user.id} userId={user.id} />}`, and mobile drawer trigger `.mobile-menu-btn` alongside `.brand-link.dashboard-mobile-brand` hidden on desktop via CSS specificity).
- **`src/services/`**:
  - `apiClient.js`: Configures Axios `baseURL` from `import.meta.env.VITE_API_URL || 'http://localhost:5000/api'`, injects `Authorization: Bearer <token>` from `localStorage` (`TOKEN_STORAGE_KEY = 'reservehub_token'`), and invokes `onUnauthorizedHandler` on HTTP `401` for non-credential endpoints.
  - `authService.js`, `adminUserService.js`, `adminAnalyticsService.js`, `resourceService.js`, `bookingService.js`, `notificationService.js`: Typed REST wrappers matching the backend API contracts (including `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /admin/analytics`, `GET /admin/bookings/export` using `responseType: 'blob'` with JSON `Blob` error decoding, `GET /resources/:id/availability*`, and `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`; omitting `isActive` from `PATCH /resources/:id` and stripping `'all'`/empty filters).
- **`src/utils/`**:
  - `dateTime.js`: `getTodayIstDateString`, `shiftIstDateString`, `getIstWeekStartString`, `formatIstDayHeader`, `formatIstWeekRangeLabel`, `formatIstDate`, `formatIstTimeSlot`, `isBookingCancellable`, and `formatRelativeTime` (`Just now`, `<N>m ago`, `<N>h ago`, `Yesterday`, `<N>d ago`, falling back to `formatIstDate`) implemented using fixed `Asia/Kolkata` (`UTC+05:30`) calculation and `Intl.DateTimeFormat(..., { timeZone: 'Asia/Kolkata' })`.
  - `errorUtils.js`: `extractErrorMessage` and `extractFieldErrors` safely surfacing backend `errors[]`/`message` payloads or `ERR_NETWORK` messages.
  - `resourceMeta.js`: Maps backend category keys to human labels and category imagery (`conference-room.svg` fallback for `conference-room`).
- **`src/pages/` & `index.html`**: Adds `<meta name="referrer" content="no-referrer" />` in `client/index.html` and serves `14` route pages (`LandingPage`, `LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `UserDashboardPage`, `ResourcesPage`, `ResourceBookingPage`, `MyBookingsPage`, `AdminDashboardPage`, `AdminUsersPage`, `AdminResourcesPage`, `AdminBookingsPage`, `NotFoundPage`) with co-located plain CSS (`AuthPages.css`, `BookingPage.css`, `Dashboard.css`, `LandingPage.css`, `Resources.css`, `TablePages.css`, `AdminPages.css`). `ResetPasswordPage` captures `?token=` into component state and immediately scrubs it from `window.location.href` via `setSearchParams(..., { replace: true })`.

### Client Authentication, Routing & Workflows
- **Session Restoration Flow:** On startup, `AuthProvider` initializes `isInitializing` when a stored JWT exists, calls `GET /api/auth/me` with `isMounted` guard, stores the verified DB-backed user in context, or clears `localStorage` via `clearSession` on verification failure. Route guards render a loading spinner while `isInitializing` is true to prevent premature redirects.
- **User Booking, Weekly Calendar & Alternative Suggestions Workflow:** Faculty and club heads browse active resources (`/resources`), filter by category or client-side search, view simplified personal dashboards (`/dashboard` with stats cards positioned directly above `Recent Bookings` and `Browse Resources` retained in empty states), inspect **Daily** (`12` slots) and **Weekly** (`Previous Week`, `Today`, `Next Week` across Monday–Sunday) IST availability on `/resources/:id/book`, click an open weekly slot to switch directly into Daily view with that slot preselected, select **`1–8` consecutive open `1`-hour slots** with inline non-consecutive/`> 8h` guards and live `Start Time` / `End Time` / `Total Duration` summaries (`ResourceBookingPage.jsx`, `dateTime.js`), request up to `3` **Alternative Slot Suggestions** (`GET /api/resources/:id/availability/suggestions`) manually or automatically on `HTTP 409` submission conflict without reducing requested duration, track `Admin note` feedback on `/my-bookings`, and cancel future `pending`/`approved` bookings with confirmation dialogs.
- **Admin Dashboard Analytics & Management Workflow:** Admins review live MongoDB analytics on `/admin/dashboard` (resource active/inactive totals, non-admin `faculty`/`club_head` user totals & pending approvals, all five booking status counts, and top-5 approved-booking horizontal progress bars labeled explicitly by approved request count alongside independent loading/error/retry states and recent pending queues), filter and approve/reject pending `faculty`/`club_head` accounts (`/admin/users`, refreshing stale rows on error via `{ preserveError: true }`), inspect read-only detail modals (**User Account Details** and **Booking Request Details**) closed via top-right `×`, backdrop click, or `Escape` without redundant bottom `Close` buttons, create/edit/toggle resource availability (`/admin/resources`), review booking requests (`/admin/bookings` — including independent non-blocking resource-filter warning/retry alerts, `From`/`To` IST date-range filters, visible `409 Conflict` banners preserved on list refresh, and an **Export CSV** action using authenticated Axios `responseType: 'blob'` downloads with `isExporting` loading state, JSON `Blob` error decoding, and deferred `setTimeout(..., 1000)` `URL.revokeObjectURL` cleanup). Similarly, `/my-bookings` refreshes booking rows on failed cancellation while keeping the `error` banner visible, and `/register` aligns input `maxLength` bounds (`100`/`50`/`100`/`100`) with backend validation.
- **In-App Notification Polling Lifecycle & Race Protection (`NotificationBell.jsx` + `DashboardLayout.jsx`):**
  - Rendered exclusively inside `{user?.id && <NotificationBell key={user.id} userId={user.id} />}`. React `key={user.id}` plus `userId` guard ensure that logout unmounts the component and clears `setInterval`, while account switching resets all client notification state immediately without leaking previous-user notifications.
  - Runs an initial `getUnreadCount()` sync on mount and polls every `POLL_INTERVAL_MS = 30000` (`30` seconds) using live refs (`isOpenRef`, `pageRef`, `activeUserRef`): when the dropdown is closed, polling hits `/api/notifications/unread-count`; when open, polling refreshes `/api/notifications?page=<current>&limit=8` silently without flashing loading spinners.
  - Guards against network response races using monotonic sequence counters (`unreadSeqRef` and `listSeqRef`), `activeUserRef` identity verification, and cross-mutation locks (`markingId || isMarkingAll`), preventing slower in-flight background polls from overwriting newer mark-one, mark-all, or page-navigation state.
- **Assessment Security Trade-off (`F4`):** Storing JWT Bearer tokens in `localStorage` is retained as an explicit SPA assessment trade-off (noted in `AuthProvider.jsx`) rather than migrating backend CORS/auth to `HttpOnly` cookies; production deployments should prefer `HttpOnly` cookies + CSRF protection or short-lived access tokens.
- **Responsive Design & Verification:** Tested across desktop (`1280x800` / `1440x900`) and mobile (`390x844`) viewports with responsive grids, scrollable `.table-wrapper` containers, mobile sidebar drawer navigation, responsive full-width mobile notification panel, and clean `oxlint` (`0` warnings, `0` errors across `48` files) and `vite build` (`2345` modules in `1.35s`) output.

---

## 3. Backend Architecture (`server/`)

The backend uses Node.js and Express.js v5 with ES Modules (`"type": "module"`).

### Startup & Configuration Flow *(Implemented)*

1. **`config/env.js`**:
   - Loads `server/.env` via `dotenv.config({ path: ..., quiet: true })`.
   - Validates `MONGO_URI` (required non-empty string), `PORT` (integer `1–65535`, default `5000`), `NODE_ENV` (default `'development'`), `CLIENT_URL` (required explicit HTTP/HTTPS origin without wildcards, paths, queries, or credentials when `NODE_ENV=production`; defaults to `'http://localhost:5173'` otherwise), `JWT_SECRET` (required, `>= 32` UTF-8 bytes in all environments), `JWT_EXPIRES_IN` (defaults to `'1d'`; positive duration string or positive numeric seconds converted to `Number`), and optional `SMTP_*` settings (`SMTP_HOST`, `SMTP_PORT` default `587`, `SMTP_SECURE`, paired `SMTP_USER`/`SMTP_PASS`, `SMTP_FROM` without logging credentials).
   - Fails fast with exit code `1` and safe error messages (no secret values logged) on invalid configuration; exports a frozen `env` object.
2. **`config/db.js`**:
   - `connectDB()` connects via `mongoose.connect(env.mongoUri)`, logs the connected database name, masks any URI credentials in connection errors, logs the sanitized message, and **rethrows** errors so callers control cleanup and exit behavior.
3. **`server.js`**:
   - Imports `env`, `app`, `connectDB`, `User`, `Resource`, `Booking`, `Notification`, and `backfillLegacyBookingSlotStarts`.
   - Inside `startServer()`, awaits `connectDB()`, explicitly awaits `Promise.all([User.init(), Resource.init(), Booking.init(), Notification.init()])` so unique, partial unique, multikey `slotStarts`, and notification deduplication indexes exist before serving requests, runs idempotent `backfillLegacyBookingSlotStarts()` so legacy single-hour records without `slotStarts` participate in overlap protection, starts `app.listen(env.port)` only after initialization succeeds, and catches startup/index errors to exit with code `1`.
4. **`app.js` & Security Middleware (`Phase 8`):**
   - Exports `createApp(options = {})` (and default `createApp()`), disabling `x-powered-by` and keeping Express `trust proxy` at its default (`false`).
   - Registers middleware in order:
     1. `app.disable('x-powered-by')` & `helmet()` (standard browser security headers including default CSP, `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`)
     2. `cors({ origin: env.clientUrl, exposedHeaders: ['Content-Disposition'] })` (without cookie `credentials`, matching Bearer JWT auth while exposing CSV download filenames to browser Axios clients)
     3. `express.json({ limit: '16kb' })`
     4. `GET /api/health`
     5. `app.use('/api/auth', createAuthRouter(options.authRateLimit))` (applies independent `express-rate-limit` limiters: `10`/IP/`15m` on `/login`, `5`/IP/`15m` on `/register`, `5`/IP/`15m` on `/forgot-password`, and `10`/IP/`15m` on `/reset-password` with standard `RateLimit-*` headers and `429` JSON; uses `1000` headroom when `NODE_ENV=test` unless overridden)
     6. `app.use('/api/admin/users', adminUserRoutes)`
     7. `app.use('/api/admin/analytics', adminAnalyticsRoutes)`
     8. `app.use('/api/admin/bookings', adminBookingRoutes)` *(mounted before `/api/bookings` so `/export` precedes `/:id` routes)*
     9. `app.use('/api/resources', resourceRoutes)` (includes `GET /:id/availability`, `GET /:id/availability/week`, and `GET /:id/availability/suggestions`)
     10. `app.use('/api/bookings', bookingRoutes)`
     11. `app.use('/api/notifications', notificationRoutes)`
     12. `notFound` (`404`)
     13. `errorHandler` (`413` payload-too-large handling, `400`, `409`, `500` last)

### Implemented Backend Layers (`server/`)

- **`validators/`**:
  - `authValidator.js`: `validateRegister`, `validateLogin`, `validateForgotPassword`, and `validateResetPassword` enforce plain-object payloads, strict `typeof === 'string'` type checks (blocking NoSQL operator objects), email format/normalization, reset token bounds (`<= 256` chars), password length (`8` chars min to `72` UTF-8 bytes max), explicit field allowlisting, public `admin` registration blocking (`403`), and rejection of client-supplied administrative fields (`403`).
  - `adminUserValidator.js`: `validateUserIdParam`, `validateListUsersQuery`, `validateApproveUser`, and `validateRejectUser` validate MongoDB `ObjectId` parameters, allowlisted query params (`approvalStatus`, `role` in `['faculty', 'club_head']`), optional `rejectionReason` (`1–500` chars), and strictly reject unexpected query or body fields (`400`).
  - `resourceValidator.js`: `validateResourceIdParam`, `validateListResourcesQuery`, `validateCreateResource`, `validateUpdateResource`, and `validateUpdateResourceStatus` enforce `ObjectId` format (`400`), allowlisted query/body keys (`400`), duplicate/array/object-shaped query rejection (`400`), non-admin `isActive` query restriction (`403`), integer `capacity >= 1`, `RESOURCE_CATEGORIES` enum values, and strict boolean `isActive` payloads (`400`).
  - `bookingValidator.js`: `validateBookingIdParam`, `validateAvailabilityQuery`, `validateWeeklyAvailabilityQuery`, `validateSuggestionsQuery`, `validateCreateBooking`, `validateListMyBookingsQuery`, shared `parseAdminBookingFilterQuery` (`validateListAllBookingsQuery` & `validateExportBookingsQuery`), `validateReviewBooking`, and `validateCancelBooking` enforce `ObjectId` params (`400`), allowlisted query/body fields (`400`), duplicate/array/non-string query rejection (`400`), `YYYY-MM-DD` calendar validity (plus `startDate <= endDate` on admin list/export queries, non-elapsed week checks for `/week`, and today/future checks for `/suggestions`), `startHour` (`8..19`), `durationHours` (`1..MAX_BOOKING_HOURS` = `8`, `startHour + durationHours <= 20`), strict ISO-8601 offset timestamps, `Asia/Kolkata` `1–8` hour aligned consecutive booking validation (`08:00–20:00` IST) + future checks (`400`), trimmed `purpose` (`1–500` chars), and optional `adminNote` (`1–500` chars).
  - `notificationValidator.js`: `validateNotificationIdParam` validates `:id` as `ObjectId` (`400`), and `validateListNotificationsQuery` enforces allowlisted query keys (`page`, `limit`, `unreadOnly`), rejects duplicate/non-string parameters, bounds `page` to `1..10000` (`MAX_PAGE = 10000`, preventing MongoDB 32-bit `.skip()` overflow) and `limit` to `1..50` (`MAX_LIMIT = 50`), and validates boolean string `"true"`/`"false"` for `unreadOnly`.
- **`utils/slotTime.js` & `utils/csvExport.js`**:
  - `slotTime.js`: Provides `BOOKING_TIMEZONE` (`'Asia/Kolkata'`), `OPERATING_START_HOUR` (`8`), `OPERATING_END_HOUR` (`20`), `MAX_BOOKING_HOURS` (`8`), `isValidCalendarDate`, `parseIstDateString`, `getIstDateString`, `formatIstTimeString`, `formatIstDateTimeString`, `shiftIstDateString`, `getIstWeekRange`, `parseStrictIsoTimestamp`, `validateIstOneHourSlot`, `validateIstBookingRange`, `computeSlotStarts`, `getIstOperatingDayBounds`, and `buildDailySlots` (12 daily slots).
  - `csvExport.js`: Implements `neutralizeCsvFormula` (CWE-1236 protection prefixing `'` before triggers matching `/^[\s\u0000-\u001F\u007F\u00A0\u200B\uFEFF]*[=+\-@\t\r]/`), `escapeCsvCell` (RFC 4180 quoting/doubled quotes), and `buildCsvDocument` (`\r\n`-delimited CSV with guaranteed header emission).
- **`services/`**:
  - `authService.js`: Implements `registerUser`, `loginUser` (embedding `tokenVersion` into `HS256` JWTs), `requestPasswordReset` (32-byte `crypto.randomBytes` -> SHA-256 hash stored with `15`-minute expiry, dummy hashing + `200ms` non-test timing floor on unknown emails, scoped `{ _id, resetPasswordTokenHash }` rollback + `sanitizeDeliveryError` redaction returning identical generic `200` on SMTP errors), `resetPasswordWithToken` (atomic single-use `findOneAndUpdate` resetting bcrypt hash, incrementing `tokenVersion` by `1`, and unsetting token fields), and `sanitizeUser`.
  - `emailService.js`: Implements Nodemailer `sendPasswordResetEmail` using `env.smtp`, restricting `jsonTransport: true` defaults and `setEmailTransportForTests` strictly to `NODE_ENV=test`.
  - `adminUserService.js`: Implements `listManagedUsers`, `getManagedUserById`, `approveUserAccount`, `rejectUserAccount`, and `formatManagedUser` (returning `reviewedBy` as admin ID string only and excluding `password`).
  - `adminAnalyticsService.js`: Implements `getAdminAnalyticsSummary`, running parallel MongoDB aggregations across `Resource`, `Booking`, and `User` (`$in: ['faculty', 'club_head']`), initializing zero counts across all `BOOKING_STATUSES`, and ranking top `5` resources by `approved` booking count.
  - `resourceService.js`: Implements `listResources`, `getResourceById`, `createResource`, `updateResource`, `updateResourceStatus`, and `formatResource`, scoping non-admin queries to `isActive: true` in MongoDB and executing atomic `findByIdAndUpdate` mutations with `runValidators: true`.
  - `bookingService.js`: Implements `getResourceAvailability`, `getResourceWeeklyAvailability`, `getResourceAvailabilitySuggestions`, `createBookingRequest`, `listMyBookings`, shared `buildAdminBookingFilterQuery` (`listAllBookings` & `exportBookingsAsCsv` exporting `13` non-PII IST columns via minimal `BOOKING_EXPORT_POPULATE`), `getBookingById`, `approveBooking`, `rejectBooking`, `cancelBooking`, and `formatBooking` (safely projecting `userId`/`resourceId`/`reviewedBy` without `password`), atomic `findOneAndUpdate` transitions, `11000` -> `409` duplicate-key mapping, and invokes `notificationService.js` event hooks after successful domain transitions.
  - `notificationService.js`: Implements `notifyAdminsOfNewRegistration`, `notifyUserOfAccountDecision`, `notifyAdminsOfNewBooking`, `notifyUserOfBookingDecision`, `notifyAdminsOfBookingCancellation`, `listUserNotifications`, `getUnreadNotificationCount`, `markNotificationAsRead` (with concurrent-delete `404` & `recipientId` ownership `403` checks), and `markAllNotificationsAsRead` (returning live post-update `unreadCount` via `countDocuments`).
- **`controllers/`**: `authController.js` (`register`, `login`, `forgotPassword`, `resetPassword`, `getMe`), `adminUserController.js` (`getUsers`, `getUserById`, `approveUser`, `rejectUser`), `adminAnalyticsController.js` (`getAnalytics`), `resourceController.js` (`getResources`, `getResourceById`, `createResource`, `updateResource`, `updateResourceStatus`), `bookingController.js` (`getResourceAvailability`, `getResourceWeeklyAvailability`, `getResourceAvailabilitySuggestions`, `createBooking`, `getMyBookings`, `getAllBookings`, `exportAdminBookingsCsv`, `getBookingById`, `approveBooking`, `rejectBooking`, `cancelBooking`), and `notificationController.js` (`getMyNotifications`, `getMyUnreadCount`, `markOneRead`, `markAllRead`).
- **`routes/`**: `authRoutes.js` (`/api/auth`), `adminUserRoutes.js` (`/api/admin/users`), `adminAnalyticsRoutes.js` (`/api/admin/analytics`), `adminBookingRoutes.js` (`/api/admin/bookings`), `resourceRoutes.js` (`/api/resources`), `bookingRoutes.js` (`/api/bookings`), and `notificationRoutes.js` (`/api/notifications`).

### REST API Endpoint Reference *(Implemented)*

| Method & Path | Access | Summary |
| --- | --- | --- |
| `GET /api/health` | Public | Database connectivity status (`200` connected / `503` degraded) |
| `POST /api/auth/register` | Public (`5`/15m rate-limited) | Register `faculty` or `club_head` account (`pending` approval) |
| `POST /api/auth/login` | Public (`10`/15m rate-limited) | Authenticate `approved` user and issue `HS256` JWT |
| `POST /api/auth/forgot-password` | Public (`5`/15m rate-limited) | Generate 15-min SHA-256 reset token and send generic `200` email response |
| `POST /api/auth/reset-password` | Public (`10`/15m rate-limited) | Atomically consume single-use token, update bcrypt hash, and increment `tokenVersion` |
| `GET /api/auth/me` | Authenticated | Return current sanitized DB user profile |
| `GET /api/admin/users` | `admin` | List `faculty` & `club_head` accounts (`?approvalStatus`, `?role`) |
| `GET /api/admin/users/:id` | `admin` | Inspect single managed user details |
| `PATCH /api/admin/users/:id/approve` | `admin` | Atomically approve `pending` user account |
| `PATCH /api/admin/users/:id/reject` | `admin` | Atomically reject `pending` user account with optional `rejectionReason` |
| `GET /api/admin/analytics` | `admin` | Live resource, booking status, managed user, and top-5 approved resource metrics |
| `GET /api/admin/bookings/export` | `admin` | Export filtered bookings (`?status`, `?resourceId`, `?userId`, `?startDate`, `?endDate`) as UTF-8 CSV |
| `GET /api/resources` | Approved users & `admin` | List active resources (admins can filter `?isActive` & view inactive) |
| `GET /api/resources/:id` | Approved users & `admin` | Fetch resource details (`404` for non-admin if inactive) |
| `POST /api/resources` | `admin` | Create new resource |
| `PATCH /api/resources/:id` | `admin` | Update `name`, `description`, `category`, or `capacity` |
| `PATCH /api/resources/:id/status` | `admin` | Toggle resource `isActive` status idempotently |
| `GET /api/resources/:id/availability` | Approved users & `admin` | Daily `12`-slot IST availability (`?date=YYYY-MM-DD`) |
| `GET /api/resources/:id/availability/week` | Approved users & `admin` | Monday–Sunday weekly IST availability (`?date=YYYY-MM-DD`) |
| `GET /api/resources/:id/availability/suggestions` | Approved users & `admin` | Up to `3` open alternative blocks (`?date`, `?startHour`, `?durationHours`) |
| `POST /api/bookings` | `faculty`, `club_head` | Submit `pending` booking request (`1–8` consecutive IST hours + `purpose`) |
| `GET /api/bookings/my` | Authenticated owner | List requester's own bookings |
| `GET /api/bookings` | `admin` | List all bookings (`?status`, `?resourceId`, `?userId`) |
| `GET /api/bookings/:id` | Booking owner or `admin` | View booking details (`403` for non-owner non-admin) |
| `PATCH /api/bookings/:id/approve` | `admin` | Atomically approve `pending` booking with overlap & DB unique-index guards |
| `PATCH /api/bookings/:id/reject` | `admin` | Atomically reject `pending` booking with optional `adminNote` |
| `PATCH /api/bookings/:id/cancel` | Booking owner | Owner self-cancel of future `pending` or `approved` booking |
| `GET /api/notifications` | Approved authenticated user | List caller's notifications newest-first (`?page`, `?limit`, `?unreadOnly`) |
| `GET /api/notifications/unread-count` | Approved authenticated user | Return caller's `{ unreadCount }` badge value |
| `PATCH /api/notifications/:id/read` | Notification recipient | Atomically mark one owned notification read and return updated `unreadCount` |
| `PATCH /api/notifications/read-all` | Approved authenticated user | Mark all caller's unread notifications read and return `{ modifiedCount, unreadCount }` |
- **`middleware/authMiddleware.js`**: Implements `protect` and `authorizeRoles(...roles)`.
- **`middleware/rateLimitMiddleware.js`:** Implements `createAuthLimiters()` (`loginLimiter` `10/15m`, `registerLimiter` `5/15m`, `forgotPasswordLimiter` `5/15m`, `resetPasswordLimiter` `10/15m`, `standardHeaders: true`, `legacyHeaders: false`, HTTP `429` JSON `{ success: false, message }`).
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
   - Signs JWT with `{ sub: user._id.toString(), role: user.role, tokenVersion }`, `env.jwtSecret`, `algorithm: 'HS256'`, and `expiresIn: env.jwtExpiresIn`.
4. **JWT Verification (`protect` in `authMiddleware.js`):**
   - Extracts token from `Authorization` header using a case-insensitive `Bearer` scheme comparison.
   - Verifies token with `jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] })`, catching expired (`401`) and invalid (`401`) tokens.
   - Requires a valid positive finite numeric `exp` claim (`401` if absent/invalid) and a valid MongoDB `ObjectId` in `decoded.sub`.
   - Queries the live user from MongoDB (excluding `password`), returns `401` if deleted, validates `decoded.tokenVersion` against the user's database `tokenVersion` (`0` compatibility for legacy untouched accounts, `401` once incremented by password reset), returns `403` if `approvalStatus !== 'approved'`, and attaches sanitized user context (sourced from MongoDB rather than trusting JWT claims) to `req.user`.
5. **Password Recovery Flow (`POST /api/auth/forgot-password` & `POST /api/auth/reset-password`):**
   - `requestPasswordReset` creates a 32-byte random token, stores its SHA-256 digest (`resetPasswordTokenHash`) with a 15-minute `resetPasswordExpiresAt`, delivers `<CLIENT_URL>/reset-password?token=<rawToken>` via `emailService.js`, performs dummy hashing + `200ms` non-test response padding for unregistered emails, and rolls back only `{ _id, resetPasswordTokenHash }` while logging redacted errors (`sanitizeDeliveryError`) on SMTP failure so registered/unregistered emails return identical `200` responses.
   - `resetPasswordWithToken` validates the 64-hex token and password policy, hashes with `bcryptjs` (`10` rounds), and atomically updates `password`, `$inc: { tokenVersion: 1 }`, and `$unset: { resetPasswordTokenHash, resetPasswordExpiresAt }` via `findOneAndUpdate`.
6. **Role-Based Authorization (`authorizeRoles(...roles)`):**
   - Validates permitted roles (`'club_head'`, `'faculty'`, `'admin'`) at middleware configuration time.
   - Checks `req.user` (`401` if unauthenticated), enforces `req.user.approvalStatus === 'approved'` (`403` defense-in-depth check), and verifies `roles.includes(req.user.role)` (`403` otherwise).
7. **Current User Profile (`GET /api/auth/me`):**
   - Protected by `protect`; returns `200` with `sanitizeUser(req.user)` excluding `password`, `_id`, and `__v`.
8. **Initial Admin Provisioning (`server/scripts/seedAdmin.js`):**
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

### Booking Management, Weekly Availability & Suggestions Flow *(Phases 6, 9.4, 9.5 & 9.7)*

All booking and availability endpoints require `protect`:

1. **Timezone, Operating Hours & `1–8` Hour Consecutive Policy (`server/utils/slotTime.js`):**
   - Uses **`Asia/Kolkata`** (`UTC+05:30`) with exact-hour boundaries from **`08:00` to `20:00` IST** (`12` daily 1-hour slots: `08:00 - 09:00` through `19:00 - 20:00`).
   - `validateIstBookingRange(startTime, endTime)` enforces `1` to `MAX_BOOKING_HOURS` (`8`) consecutive hours on a single IST operating day (`endTime > startTime`, exact hourly boundaries within `08:00–20:00` IST) and rejects `>= 9` hour selections (`400 Bad Request`), matching suggestion queries (`1–8` hours). Exports `computeSlotStarts(startTime, endTime)` for multikey indexing.
   - Validates real calendar dates (rejecting impossible dates such as `2026-02-29`, `2026-02-30`, and `2026-04-31`) and strict ISO-8601 timestamps with explicit offsets, rejecting past dates or elapsed slots with `400 Bad Request`.
2. **Daily & Weekly Slot Availability (`GET /api/resources/:id/availability` & `/availability/week` — `admin`, `faculty`, `club_head`):**
   - Non-admins receive `404 Resource not found` for missing or inactive resources; admins receive `404` if missing and `400 Resource is currently inactive` if inactive.
   - Daily availability queries `Booking` for `status: 'approved'` overlapping `[dayStart, dayEnd)` and checks interval overlap (`bookingStartMs < slotEndMs && bookingEndMs > slotStartMs`) across all 12 hourly windows. Weekly availability uses `getIstWeekRange(date)` (`shiftIstDateString` with `(anchor.getUTCDay() + 6) % 7`) to fetch approved bookings across Monday–Sunday in a single MongoDB query, returning `7` daily slot arrays without exposing private requester fields. **`pending`** requests do **not** reserve slots. Elapsed slots have `isPast: true, isAvailable: false`.
3. **Smart Alternative Slot Suggestions (`GET /api/resources/:id/availability/suggestions` — `admin`, `faculty`, `club_head`):**
   - Accepts `?date=YYYY-MM-DD` (today or future IST date), `?startHour=8..19`, and `?durationHours=1..8` (`startHour + durationHours <= 20`). Allows an elapsed preferred `startHour` on today's date as a search anchor, while never returning elapsed slots.
   - Fetches approved bookings once over `[date, date + 7 days]` (`SUGGESTION_LOOKAHEAD_DAYS = 7`), scans open consecutive blocks matching exact `durationHours` across each day (excluding the exact requested `startHour` on day `0`), sorts each day's candidates by nearest distance `|candidateStartHour - startHour|` then earliest `startHour`, and returns up to `SUGGESTION_MAX_COUNT` (`3`) ready-to-select blocks (`date`, `startHour`, `endHour`, `durationHours`, `label`, `startTime`, `endTime`).
   - On the client (`ResourceBookingPage.jsx`), users can click **Find Alternative Slots** or automatically inspect refreshed suggestions when `POST /api/bookings` returns `HTTP 409` due to a concurrent approval, switching directly to the suggested day/range at their preserved duration without silent truncation.
4. **Request Submission & Overlap Conflict Guards (`POST /api/bookings` — `faculty` and `club_head` only; `admin` -> `403`):**
   - Enforces active resource (`404` if missing/inactive), `1–8` hour consecutive IST validation, interval overlap check against `approved` bookings (`409`), and forces `status: 'pending'` (rejecting client-supplied administrative fields with `400`).
   - Multiple different users may submit overlapping `pending` requests for open slots, while overlapping `pending` requests by the same user for the same resource are rejected with `409 Conflict` via both a service-level interval check (`startTime < endTime && endTime > startTime`) and the MongoDB multikey partial unique index `{ userId: 1, resourceId: 1, slotStarts: 1 }` (`status: 'pending'`).
5. **Viewing, Admin Approval/Rejection & Concurrency (`GET /api/bookings/my`, `GET /api/bookings`, `GET /api/bookings/:id`, `PATCH /api/bookings/:id/approve`, `PATCH /api/bookings/:id/reject`):**
   - All populated user projections strictly omit `password`. Non-admins viewing another user's booking ID receive `403 Forbidden`.
   - `approveBooking` verifies `status === 'pending'` (`409` otherwise), future `startTime` (`400` if past), `resource.isActive === true` (`409` if inactive), and no overlapping `approved` booking (`409`), then executes atomic `Booking.findOneAndUpdate({ _id, status: 'pending' }, { $set: { ..., slotStarts } })` with duplicate-key `11000` caught from `{ resourceId: 1, startTime: 1 }` and `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`) as `409 Conflict` — preventing concurrent races even between partially overlapping multi-hour ranges (e.g., `09:00–12:00` vs `10:00–12:00`).
   - `rejectBooking` atomically transitions `pending -> rejected`, storing `reviewedBy`, `reviewedAt`, and optional `adminNote`.
6. **Backward Compatibility for Legacy Single-Hour Documents (`backfillLegacyBookingSlotStarts`):**
   - Legacy documents created before `slotStarts` existed coexist safely with the partial unique indexes because those indexes require `slotStarts: { $exists: true }`.
   - `backfillLegacyBookingSlotStarts()` queries `{ slotStarts: { $exists: false } }` idempotently at startup after `Booking.init()` and sets `slotStarts` for valid whole-hour ranges (`<= 24h`) using conditional `updateOne`, ensuring pre-upgrade `approved` and `pending` records also participate in multikey concurrency protection without manual migration or modifying `reservehub` data destructively.
7. **Owner-Only Cancellation & Deactivation Behavior:** Booking owners (`faculty`, `club_head`, or `admin` for their own bookings) can cancel future `pending` or `approved` bookings (`PATCH /api/bookings/:id/cancel`), immediately freeing all covered slots if previously `approved`. Deactivating a resource (`PATCH /api/resources/:id/status`) preserves existing `pending` and `approved` bookings while `approveBooking` refuses `pending` approvals while inactive (`409`).

### In-App Notification Event Hooks, Deduplication & Delivery Architecture *(Implemented in Enhancement Phase 3)*

1. **Post-Commit Domain Event Hooks:** Notifications are triggered strictly *after* the originating database write or atomic `findOneAndUpdate` transition succeeds — never on validation failures, rejected/duplicate transitions (`409`), or rolled-back mutations:
   - `authService.js` (`registerUser` -> `notifyAdminsOfNewRegistration`): Fans out `account_registration` to every `admin` with `approvalStatus: 'approved'`.
   - `adminUserService.js` (`approveUserAccount` / `rejectUserAccount` -> `notifyUserOfAccountDecision`): Sends `account_approved` or `account_rejected` (including optional truncated `rejectionReason`) to the target user.
   - `bookingService.js`: `createBookingRequest` triggers `notifyAdminsOfNewBooking` (`booking_requested` with `Asia/Kolkata` booking window), `approveBooking` / `rejectBooking` trigger `notifyUserOfBookingDecision` (`booking_approved` / `booking_rejected` with optional `adminNote` excerpt), and `cancelBooking` triggers `notifyAdminsOfBookingCancellation` (`booking_cancelled`).
2. **Duplicate Prevention:** Each generated notification sets a deterministic `eventKey` (`<type>:<entityId>`, e.g. `booking_approved:65f1...`) backed by a partial unique compound index `{ recipientId: 1, eventKey: 1 }` (`eventKey: { $type: 'string' }`). `dispatchNotificationDocuments` executes `Notification.insertMany(documents, { ordered: false })` so even concurrent duplicate writes for one `(recipientId, eventKey)` are deduplicated safely without failing other recipients in the batch (`11000` ignored).
3. **Best-Effort Dispatch & Failure Isolation:** `dispatchNotificationDocuments` and all five `notify*` helpers catch persistence or query errors internally and log only sanitized `error.message` diagnostics. Upstream registration, user approval, booking submission, booking review, and cancellation requests never fail or roll back if notification creation errors out; consequently, notification delivery is best-effort without background retry queues or WebSocket push.
4. **Recipient Isolation & Concurrency Controls:** Every `/api/notifications*` route uses `protect` (`notificationRoutes.js`), blocking unauthenticated callers (`401`) and `pending`/`rejected` accounts (`403`). `markNotificationAsRead` checks ownership (`403` for non-recipient, `404` if missing or deleted concurrently before/during update) and uses conditional atomic `Notification.findOneAndUpdate({ _id, recipientId, isRead: false }, ...)` before computing live `unreadCount` via `countDocuments`.

### Health API (`GET /api/health`) *(Implemented)*

- Inspects `mongoose.connection.readyState`:
  - **Connected (`readyState === 1`):** Returns HTTP `200` with `{ success: true, status: 'ok', message: 'ReserveHub API is running', database: 'connected', uptime, timestamp }`.
  - **Not Connected (`readyState !== 1`):** Returns HTTP `503` with `{ success: false, status: 'degraded', message: 'ReserveHub API is unavailable: database not connected', database, uptime, timestamp }`.
- Exposes no database credentials, connection strings, or hostnames.

### Centralized Error-Handling Architecture *(Implemented)*

- **`utils/AppError.js`**: Extends native `Error` with `statusCode`, `status` (`'fail'` or `'error'`), and `isOperational: true`.
- **`middleware/errorMiddleware.js`**:
  - `notFound`: Forwards unmatched routes (`404`) as `AppError` using `req.method` and `req.path` (without echoing query strings).
  - `errorHandler(err, req, res, next)`: Handles `res.headersSent` delegation, malformed JSON (`400`), oversized request bodies (`413`), Mongoose `ValidationError` (`400` with safe field errors), `CastError` (`400`), MongoDB duplicate-key `11000` (`409` with field names only), operational `AppError`, and unexpected `500` responses with credential-redacted server logs.

### Deferred Post-Assessment Production Hardening

- Production cloud deployment, dedicated domain-authenticated production transactional email service hosting (local verification used Windows Mailpit and live Gmail SMTPS `smtp.gmail.com:465`), large-scale CSV cursor streaming and export-specific compound indexes, WebSocket/SSE real-time push & transactional outbox retries for notifications, multi-instance rate-limit stores (`Redis`), and `HttpOnly` cookie auth migration remain deferred post-assessment enhancements *(post-reset JWT invalidation is now implemented via `User.tokenVersion`)*.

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
   - Password recovery & session revocation fields: `tokenVersion` (`Number`, `default: 0`), `resetPasswordTokenHash` (`String`, `select: false`), and `resetPasswordExpiresAt` (`Date`, `select: false`).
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

4. **`Notification` (`server/models/Notification.js`)**
   - Exports named `NOTIFICATION_TYPES` (`'account_registration'`, `'account_approved'`, `'account_rejected'`, `'booking_requested'`, `'booking_approved'`, `'booking_rejected'`, `'booking_cancelled'`) and `NOTIFICATION_ENTITY_TYPES` (`'user'`, `'booking'`) constants alongside the default `Notification` model.
   - `recipientId`: `ObjectId` (`ref: 'User'`), required.
   - `type`: `String`, required, enum validated against `NOTIFICATION_TYPES`.
   - `title`: `String`, required, trimmed, `maxlength: 160`.
   - `message`: `String`, required, trimmed, `maxlength: 500`.
   - `relatedEntity`: Optional subdocument (`_id: false`) with `{ entityType: 'user' | 'booking', entityId: ObjectId }` when linked to a workflow record.
   - `eventKey`: Optional trimmed `String` (`maxlength: 120`), storing deterministic `<type>:<entityId>` deduplication keys.
   - `isRead`: `Boolean`, `default: false`; `readAt`: optional `Date`.
   - `timestamps: true`.
   - **Indexes (`3` schema indexes + `_id_`):** `{ recipientId: 1, createdAt: -1 }` (newest-first paginated feed), `{ recipientId: 1, isRead: 1, createdAt: -1 }` (fast unread counts and `?unreadOnly=true` filtering), and partial unique `{ recipientId: 1, eventKey: 1 }` (`unique: true`, `partialFilterExpression: { eventKey: { $type: 'string' } }`).

### Database Seeding (`server/scripts/seed.js` & `server/scripts/seedAdmin.js`) *(Implemented)*

- `seed.js`: Idempotently seeds **15 sample `Resource` documents** (`14` active across all 9 categories, including `Quiet Study Room` and `Group Study Room` for placement training, plus `1` inactive `Maintenance Room`) matched by `(name, category)` without deleting or modifying existing records; refuses `NODE_ENV=production`.
- `seedAdmin.js`: Idempotently provisions the initial approved admin account via environment variables.

---

## 5. Automated Testing & Known Limitations

### Testing Architecture (`server/tests/`) *(Implemented)*

- Built with `node:test`, `node:assert/strict`, and native `fetch` (zero external test dependencies), executed sequentially (`--test-concurrency=1`) via `npm test`:
  - `user.model.test.js` (`10` tests), `resource.model.test.js` (`6` tests), `booking.model.test.js` (`11` tests): In-memory schema validation and metadata/index checks.
  - `env.test.js` (`6` tests): `JWT_SECRET`, `JWT_EXPIRES_IN` (including numeric-seconds conversion), `CLIENT_URL`, `MONGO_URI`, and optional `SMTP_*` startup validation (isolating `.env` SMTP settings via `VALID_BASE_ENV`).
  - `api.test.js` (`7` tests): Health endpoint (`503` disconnected, `200` connected), CORS headers, `404` route handling, `400` malformed JSON, and an isolated harness verifying `AppError` (`409`) and safe `500` responses.
  - `db.integration.test.js` (`6` tests): Persistence, `password` exclusion, reference population, index creation (including multikey `slotStarts` partial unique indexes), duplicate-key `11000` rejection across emails and partially overlapping multi-hour bookings, and idempotent legacy `slotStarts` backfill verification against `reservehub_test`.
  - `auth.register.test.js` (`6` tests): Public registration, bcrypt hashing, duplicate/concurrent rejection, admin/role blocking, and administrative field manipulation prevention.
  - `auth.login.test.js` (`6` tests): Approved login, `HS256` JWT verification, generic `401`, `pending`/`rejected` `403`, and invalid inputs.
  - `auth.passwordRecovery.test.js` (`9` tests): Generic anti-enumeration `200` responses, SHA-256 token storage, single-use & concurrent replay rejection (`400`), expiry & policy enforcement (`8` chars–`72` UTF-8 bytes), SMTP failure generic `200` + redacted logging + scoped rollback isolation, `tokenVersion` JWT invalidation & legacy user compatibility, and independent `5`/15m forgot + `10`/15m reset `429` limits.
  - `auth.middleware.test.js` (`8` tests): `protect` & `authorizeRoles`, case-insensitive `Bearer` schemes, mandatory `exp` check, deleted/unapproved users, spoofed JWT role rejection, and `approvalStatus` defense-in-depth inside `authorizeRoles`.
  - `auth.me.test.js` (`2` tests): Authenticated `GET /api/auth/me` profile retrieval, sensitive field exclusion, and unauthenticated/revoked-approval checks.
  - `seedAdmin.test.js` (`4` tests): CLI admin provisioning, idempotency, refusal to promote/reactivate, and env credential validation.
  - `admin.users.test.js` (`8` tests): Admin-only RBAC, listing/filtering (`faculty`/`club_head`), admin exclusion, detail lookup, approve + post-approval login/`/api/auth/me`, reject (with/without `rejectionReason`) + blocked login, unexpected field rejection (`400`), `409` invalid/repeated transitions, and concurrent approve/reject atomicity (`200` + `409`).
  - `admin.analytics.test.js` (`3` tests): Admin-only analytics guard (`401`/`403`), zero counts on empty collections, and accurate resource/booking-status/non-admin-user/top-5 approved ranking aggregation.
  - `admin.bookingsExport.test.js` (`6` tests): Auth/RBAC (`401`/`403`), CORS `Access-Control-Expose-Headers: Content-Disposition`, `Asia/Kolkata` formatting & zero PII exposure, `status`/`resourceId`/`userId`/single & paired IST date filters, validation (`400`), escaping & CWE-1236 formula neutralization (including leading whitespace/control characters & Unicode), IST midnight rollover, orphaned null references, header-only empty CSV, and pagination-independent export.
  - `resources.test.js` (`8` tests): RBAC across `/api/resources`, active-only non-admin listing vs. admin active+inactive listing, `category` and admin-only `isActive` filtering (`403` for non-admins), duplicate/malformed query rejection (`400`), non-admin `404` on inactive `:id`, creation/update validation, idempotent `PATCH /:id/status`, and DB integrity after failed/unauthorized writes.
  - `availability.week.test.js` (`3` tests): Weekly availability RBAC & inactive resource checks, `YYYY-MM-DD` Monday–Sunday anchor equivalence across weekdays, elapsed-week/invalid-date rejection (`400`), and multi-hour approved blocking vs. pending/rejected/cancelled non-blocking without private leakage.
  - `availability.suggestions.test.js` (`4` tests): Suggestion query validation (`date`, `startHour`, `durationHours <= 8`, overflow past `20:00`), elapsed today anchor lookup excluding elapsed suggestions, nearest-hour & next-day ranking up to `3` results, and `1–8` hour block boundaries.
  - `bookings.test.js` (`11` tests): RBAC across availability & `/api/bookings`, 12 IST slots (`08:00–20:00`), pending non-blocking vs. approved blocking availability, inactive resource handling (`404`/`400`), calendar/slot/operating-hours/future-slot and `8`-hour maximum vs. `9`/`12`-hour rejection (`400`) validation, multi-user pending allowed vs. concurrent same-user duplicate pending rejected (`409`), atomic concurrent approvals (`200` + `409`), consecutive multi-hour workflows, and backward compatibility with legacy single-hour documents lacking `slotStarts`.
  - `notifications.test.js` (`6` tests): `Notification` index verification, account registration & approval/rejection notification recipients (`pending`/`rejected` blocked with `403`), booking request/approval/rejection/cancellation notifications with idempotent deduplication, ownership (`403`/`404`), newest-first pagination & unread counts, failure isolation keeping domain mutations intact when `Notification.insertMany` fails, and concurrent `PATCH /:id/read`, `?unreadOnly=true`, `MAX_PAGE` (`400`), and partial `ordered: false` batch duplicate `eventKey` handling.
  - `security.test.js` (`5` tests): Login (`10/15m`) & independent registration (`5/15m`) rate limits (`429` JSON, `RateLimit-*` headers, no `X-RateLimit-*`), unaffected non-auth routes, spawned `NODE_ENV=production` limit verification with `trust proxy: false`, Helmet security headers + disabled `X-Powered-By` + CORS preservation, and HTTP `413` JSON on `>16kb` payloads.
- **Latest Backend Automated Result (`reservehub_test`):** **135 passed, 0 failed, 0 skipped** across **21 suites** (`48688.19ms` after Phase 3.3 fixes; backend unchanged during Phase 3.4 CSS fix); **`npm audit --omit=dev`: `0` vulnerabilities** across both `server/` and `client/`.
- **Enhancement Phase 3 Live Notification Browser E2E Verification (`reservehub_phase3_4_notify_verify`):** Headless Chrome (`1440×900` @ `2x` and `390×844` mobile) verified `12/12` checks across all three authenticated roles (`admin`, `faculty`, `club_head`), live `30`-second polling badge updates, pagination (`limit = 8`, `Page 1 of 2` / `Page 2 of 2`), relative timestamps, mark-one/mark-all actions, loading/empty/`500` error states, delayed-response race protection, logout timer cleanup & cross-account isolation, mobile responsiveness, and zero unexpected application console errors (capturing `2880×1800` screenshots `17–18` after fixing a desktop CSS specificity override on `.brand-link.dashboard-mobile-brand` in `DashboardLayout.css`). `reservehub_phase3_4_notify_verify` was dropped and `reservehub` preserved (`7` users, `17` resources, `4` bookings).
- **Enhancement Phase 2 Live CSV Export Browser E2E Verification (`reservehub_phase2_4_csv_verify`):** Headless Chrome (`1440×900` @ `2x`, `acceptDownloads: true`) verified `9/9` checks against `24` seeded fictional bookings: `Export CSV` CTA, unfiltered `24`-row export with `Content-Disposition` filename (`reservehub-bookings-YYYY-MM-DD.csv`), filtered accuracy across status/resource/`From`–`To` dates, `13` IST columns, Unicode/quotes/commas preservation & formula prefixing (`'`), header-only empty CSV, `"Exporting CSV..."` loading state & JSON `Blob` error decoding, and desktop/mobile (`390×844`) responsive checks (capturing `2880×1800` screenshot `16`). Temporary downloads and `reservehub_phase2_4_csv_verify` were cleaned up and `reservehub` preserved (`7` users, `17` resources, `4` bookings).
- **Enhancement Phase 1 Live SMTP & Browser E2E Verification (`reservehub_mailpit_verify`, `reservehub_phase1_5_verify` & `reservehub_gmail_verify`):** Live Windows **Mailpit** (`v1.35.1` at `127.0.0.1:1025` / `:8025`) **and** subsequent live **Gmail SMTP** (`smtp.gmail.com:465`, `SMTP_SECURE=true`, Google App Password), Express API (`NODE_ENV=development`), Vite (`localhost:5185`), and headless Chrome verified Nodemailer `verify()`, end-to-end forgot-password link delivery & inbox reception, subject/content inspection, URL `?token=` scrubbing, single-use & expired link errors, old-vs-new login parity, prior JWT `tokenVersion` invalidation (`401`), SMTP failure rollback & generic `200` parity, and `10/10` browser UI checks across desktop (`1440×900` @ `2x`, generating `2880×1800` screenshots `13–15`) and mobile (`390×844`). Isolated DBs were dropped afterward and `reservehub` dev data remained preserved (`7` users, `17` resources, `4` bookings).
- **Phase 9.7 Final Browser E2E Verification (`reservehub_phase9_final_e2e`):** Live React + Vite (`http://localhost:5178`) connected to isolated Express (`http://localhost:5045`) and MongoDB passed end-to-end across authentication, account approval/rejection, resource CRUD/visibility, daily & weekly availability calendars, `8`-hour consecutive booking limit enforcement, double-booking `409` prevention, Admin Analytics (`GET /api/admin/analytics`), Smart Alternative Slot Suggestions + `409` recovery, owner cancellation, desktop (`1280x800`) & mobile (`390x844`) responsiveness, and logout route protection with `0` console errors and `0` unexpected `5xx` errors (`429` login limiter observed and verified after `10` same-IP logins). Development database `reservehub` preserved (`7` users, `17` resources, `4` bookings).
- **Frontend Automated Verification (`client/`):** `oxlint` (`0` warnings, `0` errors across `48` files) and `vite build` (`2345` modules transformed in `1.35s`) passed cleanly.
- **Prior Verification Milestones:** Phase 8.6 smoke E2E (**8/8** scenarios, `reservehub_phase8_smoke_verify`), post-review multi-slot E2E (**6/6** scenario groups, `reservehub_review_verify`) + legacy DB upgrade simulation (`reservehub_legacy_sim`), Phase 7.9 full E2E (**46/46** scenarios across desktop & mobile, `reservehub_phase7_e2e_verify`), and Phase 6 live HTTP E2E (**16/16** scenarios, `reservehub_e2e_verify`) plus manual Postman & MongoDB Compass walkthroughs across Phases 3–6.

### Known Limitations & Deferred Scope

- **Large-Scale CSV Export Buffering & Export Indexes (`Activity 11` Deferred):** `exportBookingsAsCsv` builds the CSV document in memory after `.populate(...)`, and `Booking` omits export-specific compound `{ startTime: -1, createdAt: -1 }` / `{ status: 1, startTime: -1 }` indexes; cursor streaming and additional indexes are deferred beyond campus-scale volume.
- **SMTP Verification vs. Production Transactional Email Hosting:** Not deployed to an external cloud host; password recovery SMTP is verified with both local Windows **Mailpit** (`127.0.0.1:1025`, recommended for evaluators) and live **Gmail SMTP** (`smtp.gmail.com:465` TLS + App Password), whereas production deployments should configure `SMTP_*` environment variables for a dedicated domain-authenticated transactional email relay (SPF/DKIM/DMARC).
- **Single-Instance In-Memory Rate-Limit Store (`Activity 8 F2`):** Auth limiters use `express-rate-limit`'s default `MemoryStore`, so counters reset on server restarts and are not shared across multiple server instances (`Redis` excluded for assessment scope).
- **Global 16 KB JSON Payload Limit (`Activity 8 F1`):** Enforced globally across JSON routes; all valid ReserveHub inputs (`<= 500` chars) stay under `1.5 KB`.
- **Dev-Only Dependency Advisories:** Production runtime dependencies have **`0` vulnerabilities** (`npm audit --omit=dev`); `npm audit` reports dev-only advisories solely inside development tooling (`nodemon` / build chain).
- **JWT Client Storage (`Activity 7 F4`):** Bearer tokens are persisted in `localStorage` (`reservehub_token`) for this assessment SPA phase; production hardening should migrate to `HttpOnly` cookies with CSRF protection.
- **Cross-Collection Concurrency Window (Standalone MongoDB):** Standalone local MongoDB does not support multi-document replica-set transactions, leaving a narrow race window between verifying `resource.isActive` in `resources` and updating `Booking` in `bookings` if a resource is deactivated concurrently during booking approval.
- **Best-Effort Notification Delivery & Deferred Completion Cron:** Automatic background transitions of elapsed `approved` bookings to `completed` (cron/scheduled jobs) and external email/push or WebSocket push notifications remain deferred. In-app notification persistence runs best-effort post-commit without a transactional outbox/retry queue so notification failures never fail domain requests, and the UI checks for updates every `30` seconds via HTTP polling.
- **Resource Media Fallback:** `conference-room.svg` serves as the local SVG vector fallback for `conference-room` resources while the remaining 8 categories use `.jpg` photography.
- **Local MongoDB Prerequisite:** Integration tests require MongoDB running on `127.0.0.1:27017` and temporarily create/drop `reservehub_test`.

---

## 6. CodeZero Reviews & Hardening Summary

- **Activity 1 ([code0-experience.md](code0-experience.md), [evidence/activity-01-review.md](evidence/activity-01-review.md)):** Implemented `H3`, `M7`, and `M8` (`env.js` production `CLIENT_URL` validation and `db.js` error propagation).
- **Activity 2 ([activity-02-review.md](activity-02-review.md)):** Verified follow-up findings (`C1`, `H3`, `H4`, `M3`, `M4`, `M10`) and implemented accepted fix `M4` in `Resource.js`.
- **Activity 3 ([evidence/activity-03-review.md](evidence/activity-03-review.md)):** Phase 3 conditional-pass review (no Critical/High findings); implemented 3 targeted fixes in `authMiddleware.js` (`authorizeRoles` `approvalStatus` check, mandatory JWT `exp` claim validation, case-insensitive `Bearer` scheme) alongside Antigravity supplementary verification of previously uninspected Phase 3 files.
- **Activity 4 ([evidence/activity-04-review.md](evidence/activity-04-review.md)):** Phase 4 review; initial broad review stopped incomplete with repetitive output after ~50,000 tokens (`6m 15s`), while a subsequent focused review reported `F1`–`F3` (all verified by Antigravity as already implemented or false positives, requiring no code changes).
- **Activity 5 ([reviews/activity-05-review.md](reviews/activity-05-review.md)):** Phase 5 CodeZero review (`0` Critical, `0` High, `0` Medium, `2` Low); `L1` (duplicate resource names allowed) retained by design and `L2` (`AppError` status calculation) deferred; zero source code fixes required.
- **Activity 6 ([reviews/activity-06-review.md](reviews/activity-06-review.md)):** Phase 6 CodeZero review (`11` findings: `7` false positives, `2` intentional design decisions, `2` confirmed defects `F5` and `F6`); added `{ userId: 1, resourceId: 1, startTime: 1 }` partial unique pending index (`Booking.js` + `11000` -> `409` in `bookingService.js`) and explicit `Promise.all([User.init(), Resource.init(), Booking.init()])` startup initialization (`server.js`).
- **Activity 7 ([reviews/activity-07-review.md](reviews/activity-07-review.md)):** Phase 7 CodeZero frontend review (`0` Critical, `0` High, `1` Medium, `4` Low); accepted fixes `F1` (disabled `Unavailable` CTA for inactive `ResourceCard`) and `F2` (non-blocking warning banner with `Retry` in `AdminBookingsPage.jsx`) implemented, `F3` & `F5` rejected, and `F4` (`localStorage` JWT trade-off) deferred.
- **Activity 8 ([reviews/activity-08-review.md](reviews/activity-08-review.md)):** Phase 8 CodeZero review (`0` Critical, `0` High, `2` Medium, `6` Low); independent verification rejected `F3` (false CSP claim against `helmet@9.0.0`), `F4` (removing `env.nodeEnv === 'test'` would break `auth.register.test.js`), and `F5`, confirmed `F6`–`F8`, deferred `F1` (`16kb` global body limit) and `F2` (single-instance `MemoryStore`), and required zero additional code changes.
- **Activity 9 & Final Attempt ([reviews/activity-09-review.md](reviews/activity-09-review.md)):** Intermediate Phase 9 CodeZero review independently verified (`9` findings: `2` intentional design observations, `5` factual inaccuracies against working tree, `2` outdated claims, `0` code fixes; rejected `Finding 9` `window.location.href` CSV approach that would trigger HTTP `401`). A subsequent final CodeZero pass was recorded as **Inconclusive** due to prolonged latency and repetitive generation, and replaced by Phase 9.7 independent source review, `8`-hour duration limit enforcement, `113/113` automated tests, and live browser E2E verification.
- **Activity 10 ([reviews/activity-10-review.md](reviews/activity-10-review.md)):** Enhancement Phase 1.3 password recovery security review (`F-A1`–`F-A8` listed by ID without verbatim descriptions in the review prompt, so hardening verified and fixed all five security criteria without fabricating unstated claims): eliminated SMTP-failure `503` enumeration (`200` + dummy hashing + `200ms` timing floor + redacted logging), scoped concurrent rollback to `{ _id, resetPasswordTokenHash }`, implemented atomic `tokenVersion` JWT invalidation preserving legacy records, added `ResetPasswordPage.jsx` `?token=` URL scrubbing + `<meta name="referrer" content="no-referrer" />`, verified env-only SMTP config, and passed `123/123` automated tests (`19` suites), live Mailpit SMTP delivery, and `10/10` browser E2E checks.
- **Activity 11 ([reviews/activity-11-review.md](reviews/activity-11-review.md)):** Enhancement Phase 2 Admin Booking CSV Export review: hardened `FORMULA_INJECTION_REGEX` in `server/utils/csvExport.js` against leading Unicode/newline whitespace and control characters, deferred `URL.revokeObjectURL` cleanup by `1000ms` in `AdminBookingsPage.jsx`, expanded `admin.bookingsExport.test.js` (`6` tests), deferred cursor streaming/export indexes/BOM, and fixed CORS `exposedHeaders: ['Content-Disposition']` uncovered during live Chrome E2E verification (`129/129` tests across `20` suites).
- **Activity 12 ([reviews/activity-12-review.md](reviews/activity-12-review.md)):** Enhancement Phase 3 In-App Notification System: Code0 entered a repetitive generation loop after `10m 41s` and stopped incomplete without usable findings. Independent source verification added monotonic `listSeqRef`/`unreadSeqRef` sequence guards and overlap locks in `NotificationBell.jsx`, added a concurrent-deletion `404` guard and live `countDocuments` unread tally in `notificationService.js`, enforced `MAX_PAGE = 10000` in `notificationValidator.js`, expanded `notifications.test.js` (`6` tests, `135/135` across `21` suites), and resolved a desktop `.brand-link.dashboard-mobile-brand` CSS specificity override in `DashboardLayout.css` identified during `12/12` live Chrome E2E checks (`17–18` `2880×1800` screenshots).

---

## 7. User Roles, Approval & Booking Workflow

### User Roles & Permissions Matrix

| Capability | Faculty (`faculty`, approved) | Club Head (`club_head`, approved) | Administrator (`admin`) |
| --- | --- | --- | --- |
| Register publicly (`pending` until approved) *(Implemented)* | Yes | Yes | No |
| Login & view `/api/auth/me` *(Implemented)* | Yes (approved only) | Yes (approved only) | Yes |
| Approve / reject user registrations *(Implemented)* | No | No | Yes |
| View Admin Analytics Dashboard *(Implemented)* | No | No | Yes |
| Browse active resources *(Implemented)* | Yes | Yes | Yes |
| Check daily, weekly & suggestion slot availability *(Implemented)* | Yes | Yes | Yes |
| Submit `1–8`h booking requests (with required `purpose`) *(Implemented)* | Yes (direct to `admin`) | Yes (direct to `admin`) | No (`403`) |
| View own booking history & cancel own bookings *(Implemented)* | Yes | Yes | Yes |
| Create / update / activate / deactivate resources *(Implemented)* | No | No | Yes |
| View all booking requests & approve / reject them *(Implemented)* | No | No | Yes |
| Cancel other users' bookings *(Blocked by Design — `403`)* | No | No | No |

### Consecutive Slot Request & Single-Level Approval Workflow *(Implemented)*

1. **Timezone, Operating Hours & Duration Policy:** All booking dates, hourly slots (`08:00–20:00` IST, `12` daily slots), single-day consecutive multi-hour ranges (`1–8` hours max), and past-slot validations use **`Asia/Kolkata`** (`UTC+05:30`).
2. **Daily & Weekly Availability Check:** Approved users inspect Daily (`GET /api/resources/:id/availability?date=YYYY-MM-DD`) and Monday–Sunday Weekly (`GET /api/resources/:id/availability/week?date=YYYY-MM-DD`) availability. Only **`approved`** bookings set `isAvailable: false` across every covered hour; **`pending`** requests do **not** reserve resources.
3. **Request Submission & Smart Suggestions:** Approved `faculty` or `club_head` selects `1–8` consecutive open future 1-hour slots (`ResourceBookingPage` displays Start Time, End Time, Total Duration, and inline validation), optionally explores up to `3` open alternatives (`GET /api/resources/:id/availability/suggestions`) across `0–7` days, provides a required `purpose`, and submits `POST /api/bookings` directly to the `admin` (stored as `status: 'pending'`). On `409 Conflict`, refreshed suggestions help reschedule without silently shrinking requested duration. Overlapping pending requests from the same user are blocked (`409`) by service and DB partial unique index guards (`{ userId: 1, resourceId: 1, slotStarts: 1 }`).
4. **Admin Review & Concurrency-Safe Conflict Prevention:** The `admin` atomically marks `pending` requests `approved` or `rejected`. Before approving, `bookingService` verifies future slot, `resource.isActive === true`, and no overlapping `approved` booking; the partial unique indexes on `{ resourceId: 1, startTime: 1 }` and `{ resourceId: 1, slotStarts: 1 }` (`status: 'approved'`) reject concurrent conflicting single-hour or multi-hour approvals with **HTTP `409 Conflict`**.
5. **Availability Refresh & Self-Cancellation:** Updated slot availability reflects live database state whenever clients fetch availability. Booking owners (`faculty`, `club_head`, or `admin` for their own bookings) can cancel future `pending` or `approved` bookings (`status: 'cancelled'`), immediately freeing all covered slots of an approved booking.

---

## 8. Development Status Summary

- **Completed & Verified (Phases 1–9.5, Phase 9.7 & Enhancement Phases 1–3):** Foundation, environment/DB setup, revised models, centralized error handling, 15-resource & admin seeders, authentication & RBAC APIs, **Forgot Password & Reset Password** with Nodemailer SMTP (verified with both Mailpit and Gmail SMTP) & `tokenVersion` revocation, admin user approval management APIs, admin analytics backend & dashboard, resource management APIs, daily & weekly availability calendars, booking & consecutive `1–8`h range validation, smart alternative slot suggestions & conflict recovery, **Admin Booking CSV Export** with IST filtering, formula neutralization, and authenticated Blob downloads, **Role-Based In-App Notifications** (`Notification` model, 5 domain event hooks with deduplication, 4 `/api/notifications*` endpoints, and 30-second polling `NotificationBell` UI), complete React + Plain CSS frontend & integration, Phase 8 security hardening (`express-rate-limit`, `helmet`, `16kb` JSON limit + `413`), **135/135** backend tests (`21` suites), `0` lint warnings/errors (`48` files), `0` production dependency vulnerabilities, and isolated live browser E2E verification (`18` `2880×1800` screenshots).
- **Intentionally Skipped / Deferred:** Live cloud deployment, production domain-authenticated email relay provisioning, large-scale CSV cursor streaming/export indexes, automatic completed transitions, WebSocket/email booking push alerts, and multi-instance hardening.
