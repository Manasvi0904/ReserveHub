# ReserveHub Architecture

This document describes the architecture for **ReserveHub**, a **college resource reservation and approval management system**, covering the implemented Phases 1–5 foundation and the planned Phase 6–10 workflows.

> **Implementation Scope:**
> - **Implemented (Phases 1–5):** React + Vite plain-CSS landing shell (lint & build verified), centralized environment & JWT validation (`server/config/env.js`), Mongoose connection (`server/config/db.js`), server startup orchestration (`server/server.js`), Express app + `GET /api/health` (`server/app.js`), `User`/`Resource`/`Booking` models (`server/models/`), centralized error handling (`AppError`, `errorMiddleware`), idempotent 15-resource seeder (`server/scripts/seed.js`), initial admin CLI seeder (`server/scripts/seedAdmin.js`), Phase 3 authentication API (`/api/auth/register`, `/api/auth/login`, `/api/auth/me`), `protect` & `authorizeRoles` middleware (`server/middleware/authMiddleware.js`), Phase 4 admin user approval management API (`/api/admin/users`), Phase 5 resource management API (`/api/resources`), and **85 automated tests across 13 suites** (`server/tests/`).
> - **Planned (Phases 6–10 — Not Yet Implemented):** Slot availability queries, booking request/approval endpoints, concurrency-safe double-booking prevention, `Asia/Kolkata` timezone validation, frontend feature pages, and production hardening (rate limiting and password-change token revocation).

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

## 2. Frontend Architecture (`client/`)

The frontend is a Single-Page Application (SPA) built with React (JavaScript), Vite (configured on strict port `5173` via `strictPort: true`), Plain CSS (CSS variables, Flexbox, and Grid), React Router, Axios, and Lucide React.

- **`src/styles/`** *(implemented)*:
  - `variables.css`: Global CSS custom properties for colors, typography, spacing, border radii, and shadows.
  - `global.css`: Base element reset, typography defaults, and shared Flexbox/Grid layout classes.
- **`src/pages/`** *(placeholder implemented)*: Route-level views with co-located plain CSS (`LandingPage.jsx` and `LandingPage.css`); future Phase 7 pages include public registration (`faculty` / `club_head`), login, pending-approval notice, resource browsing & booking request views, and admin verification/approval dashboards.
- **`src/layouts/`**, **`src/components/`**, **`src/context/`**, **`src/services/`**, **`src/utils/`** *(planned)*: Structural shells, reusable UI components, auth context, Axios API modules using `VITE_API_URL`, and client formatting helpers.
- **Verification:** `oxlint` (`0 warnings, 0 errors`) and `vite build` (`dist/` production bundle) verified cleanly.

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
   - Imports `env`, `app`, and `connectDB`, awaits `connectDB()` inside `startServer()`, starts `app.listen(env.port)` only after MongoDB connects, and catches startup errors to exit with code `1`.
4. **`app.js`**:
   - Registers middleware in order:
     1. `cors({ origin: env.clientUrl })` (without cookie `credentials`, matching Bearer JWT auth)
     2. `express.json()`
     3. `GET /api/health`
     4. `app.use('/api/auth', authRoutes)`
     5. `app.use('/api/admin/users', adminUserRoutes)`
     6. `app.use('/api/resources', resourceRoutes)`
     7. `notFound` (`404`)
     8. `errorHandler` (last)

### Implemented Backend Layers (`server/`)

- **`validators/`**:
  - `authValidator.js`: `validateRegister` and `validateLogin` enforce plain-object payloads, strict `typeof === 'string'` type checks (blocking NoSQL operator objects), email format/normalization, password length (`8` chars min to `72` UTF-8 bytes max), explicit field allowlisting, public `admin` registration blocking (`403`), and rejection of client-supplied administrative fields (`403`).
  - `adminUserValidator.js`: `validateUserIdParam`, `validateListUsersQuery`, `validateApproveUser`, and `validateRejectUser` validate MongoDB `ObjectId` parameters, allowlisted query params (`approvalStatus`, `role` in `['faculty', 'club_head']`), optional `rejectionReason` (`1–500` chars), and strictly reject unexpected query or body fields (`400`).
  - `resourceValidator.js`: `validateResourceIdParam`, `validateListResourcesQuery`, `validateCreateResource`, `validateUpdateResource`, and `validateUpdateResourceStatus` enforce `ObjectId` format (`400`), allowlisted query/body keys (`400`), duplicate/array/object-shaped query rejection (`400`), non-admin `isActive` query restriction (`403`), integer `capacity >= 1`, `RESOURCE_CATEGORIES` enum values, and strict boolean `isActive` payloads (`400`).
- **`services/`**:
  - `authService.js`: Implements `registerUser`, `loginUser`, and `sanitizeUser`.
  - `adminUserService.js`: Implements `listManagedUsers`, `getManagedUserById`, `approveUserAccount`, `rejectUserAccount`, and `formatManagedUser` (returning `reviewedBy` as admin ID string only and excluding `password`).
  - `resourceService.js`: Implements `listResources`, `getResourceById`, `createResource`, `updateResource`, `updateResourceStatus`, and `formatResource`, scoping non-admin queries to `isActive: true` in MongoDB and executing atomic `findByIdAndUpdate` mutations with `runValidators: true`.
- **`controllers/`**: `authController.js` (`register`, `login`, `getMe`), `adminUserController.js` (`getUsers`, `getUserById`, `approveUser`, `rejectUser`), and `resourceController.js` (`getResources`, `getResourceById`, `createResource`, `updateResource`, `updateResourceStatus`).
- **`routes/`**: `authRoutes.js` (`/api/auth`), `adminUserRoutes.js` (`/api/admin/users`), and `resourceRoutes.js` (`/api/resources`).
- **`middleware/authMiddleware.js`**: Implements `protect` and `authorizeRoles(...roles)`.
- **`middleware/errorMiddleware.js` & `utils/AppError.js`**: Implements `AppError`, `notFound`, and centralized `errorHandler`.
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

### Planned Backend Layers *(Phase 6 — Not Yet Implemented)*

- Slot availability (`GET /api/resources/:id/availability`) and booking request/approval `routes/`, `controllers/`, `services/`, and `validators/` will be added in Phase 6.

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
   - `userId`: `ObjectId` (`ref: 'User'`), required.
   - `resourceId`: `ObjectId` (`ref: 'Resource'`), required.
   - `startTime`: `Date`, required *(historical dates allowed at schema level; future-slot rules belong to the Phase 6 service layer)*.
   - `endTime`: `Date`, required, validated strictly `> startTime`.
   - `purpose`: `String`, required, non-empty after `trim: true`, `maxlength: 500`.
   - `status`: `String`, `enum: ['pending', 'approved', 'rejected', 'cancelled', 'completed']`, `default: 'pending'` *(only `'approved'` bookings should block conflicting time slots in Phase 6)*.
   - Optional review fields: `reviewedBy` (`ObjectId` ref `'User'`), `reviewedAt` (`Date`), `adminNote` (`String`, trimmed, `maxlength: 500`).
   - `timestamps: true`.
   - **Indexes:** `{ resourceId: 1, status: 1, startTime: 1, endTime: 1 }` and `{ userId: 1, startTime: -1 }`.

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
  - `db.integration.test.js` (`4` tests): Persistence, `password` exclusion, reference population, index creation, and duplicate email (`11000`) rejection against `reservehub_test`.
  - `auth.register.test.js` (`6` tests): Public registration, bcrypt hashing, duplicate/concurrent rejection, admin/role blocking, and administrative field manipulation prevention.
  - `auth.login.test.js` (`6` tests): Approved login, `HS256` JWT verification, generic `401`, `pending`/`rejected` `403`, and invalid inputs.
  - `auth.middleware.test.js` (`8` tests): `protect` & `authorizeRoles`, case-insensitive `Bearer` schemes, mandatory `exp` check, deleted/unapproved users, spoofed JWT role rejection, and `approvalStatus` defense-in-depth inside `authorizeRoles`.
  - `auth.me.test.js` (`2` tests): Authenticated `GET /api/auth/me` profile retrieval, sensitive field exclusion, and unauthenticated/revoked-approval checks.
  - `seedAdmin.test.js` (`4` tests): CLI admin provisioning, idempotency, refusal to promote/reactivate, and env credential validation.
  - `admin.users.test.js` (`8` tests): Admin-only RBAC, listing/filtering (`faculty`/`club_head`), admin exclusion, detail lookup, approve + post-approval login/`/api/auth/me`, reject (with/without `rejectionReason`) + blocked login, unexpected field rejection (`400`), `409` invalid/repeated transitions, and concurrent approve/reject atomicity (`200` + `409`).
  - `resources.test.js` (`8` tests): RBAC across `/api/resources`, active-only non-admin listing vs. admin active+inactive listing, `category` and admin-only `isActive` filtering (`403` for non-admins), duplicate/malformed query rejection (`400`), non-admin `404` on inactive `:id`, creation/update validation, idempotent `PATCH /:id/status`, and DB integrity after failed/unauthorized writes.
- **Latest Verified Result:** **85 passed, 0 failed, 0 skipped** across **13 suites** (isolated `reservehub_test` DB, preserving all `77` prior tests).
- **Frontend Verification:** `oxlint` (`0 warnings, 0 errors`) and `vite build` (`dist/` production bundle) passed cleanly.
- **Manual Verification:** **8 manual Postman test groups** and **MongoDB Compass** verification passed for Phase 5: local `reservehub.resources` contains `16` resources (`15` active, `1` inactive); `Placement Training Room` was created, updated, deactivated, and reactivated; `Maintenance Room` remains inactive; unauthorized creation was rejected (`403`); and the `{ category: 1, isActive: 1 }` compound index remains intact. *(Earlier, 8 manual Postman checks verified Phase 4 and 10 manual Postman checks verified Phase 3 endpoints.)*

### Known Limitations & Deferred Production Hardening

- **Rate Limiting (Deferred):** Brute-force rate limiting on `/api/auth/login` and `/api/auth/register` is deferred to Phase 8 / production hardening.
- **Password-Change Token Revocation (Deferred):** JWT invalidation upon password change (`passwordChangedAt` / `tokenVersion`) is deferred to production hardening.
- **Local MongoDB Prerequisite:** Integration tests require MongoDB running on `127.0.0.1:27017` and temporarily create/drop `reservehub_test`.
- **Pending Domain APIs:** Resource slot availability (`GET /api/resources/:id/availability`) and booking overlap/double-booking prevention in `Asia/Kolkata` (Phase 6) are not yet implemented.

---

## 6. CodeZero Reviews & Hardening Summary

- **Activity 1 ([docs/code0-experience.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/code0-experience.md), [docs/evidence/activity-01-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-01-review.md)):** Implemented `H3`, `M7`, and `M8` (`env.js` production `CLIENT_URL` validation and `db.js` error propagation).
- **Activity 2 ([docs/activity-02-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/activity-02-review.md)):** Verified follow-up findings (`C1`, `H3`, `H4`, `M3`, `M4`, `M10`) and implemented accepted fix `M4` in `Resource.js`.
- **Activity 3 ([docs/evidence/activity-03-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-03-review.md)):** Phase 3 conditional-pass review (no Critical/High findings); implemented 3 targeted fixes in `authMiddleware.js` (`authorizeRoles` `approvalStatus` check, mandatory JWT `exp` claim validation, case-insensitive `Bearer` scheme) alongside Antigravity supplementary verification of previously uninspected Phase 3 files.
- **Activity 4 ([docs/evidence/activity-04-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-04-review.md)):** Phase 4 review; initial broad review stopped incomplete with repetitive output after ~50,000 tokens (`6m 15s`), while a subsequent focused review reported `F1`–`F3` (all verified by Antigravity as already implemented or false positives, requiring no code changes).
- **Activity 5 ([docs/reviews/activity-05-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/reviews/activity-05-review.md)):** Phase 5 CodeZero review (`0` Critical, `0` High, `0` Medium, `2` Low); `L1` (duplicate resource names allowed) retained by design and `L2` (`AppError` status calculation) deferred; zero source code fixes required.

---

## 7. User Roles, Approval & Booking Workflow

### User Roles & Permissions Matrix

| Capability | Faculty (`faculty`, approved) | Club Head (`club_head`, approved) | Administrator (`admin`) |
| --- | --- | --- | --- |
| Register publicly (`pending` until approved) *(Implemented)* | Yes | Yes | No |
| Login & view `/api/auth/me` *(Implemented)* | Yes (approved only) | Yes (approved only) | Yes |
| Approve / reject user registrations *(Implemented)* | No | No | Yes |
| Browse active resources *(Implemented)* | Yes | Yes | Yes |
| Check slot availability *(Planned)* | Yes | Yes | Yes |
| Submit booking requests (with required `purpose`) *(Planned)* | Yes (direct to `admin`) | Yes (direct to `admin`) | Yes |
| View own booking history & cancel own bookings *(Planned)* | Yes | Yes | Yes |
| Create / update / activate / deactivate resources *(Implemented)* | No | No | Yes |
| View all booking requests & approve / reject them *(Planned)* | No | No | Yes |
| Cancel other users' bookings *(Planned)* | No | No | No |

### One-Hour Slot Request & Single-Level Approval Workflow *(Planned — Phase 6)*

1. **Timezone Standard:** All booking dates, fixed one-hour slots, and past-slot validations will consistently use **`Asia/Kolkata`**.
2. **Resource & Availability Check:** An approved `faculty` or `club_head` selects an active resource and target date. The frontend fetches slot availability from the backend (`GET /api/resources/:id/availability?date=YYYY-MM-DD`). Only **`approved`** bookings block time slots; **`pending`** requests do **not** reserve resources.
3. **Request Submission:** Requester selects an open one-hour slot (`startTime` / `endTime`), provides a required `purpose`, and submits a booking request directly to the `admin` (no multi-level approval). The request is stored with `status: 'pending'`.
4. **Admin Review & Concurrency-Safe Conflict Prevention:** The `admin` reviews `pending` requests and marks them `approved` or `rejected`. Before approving, the service enforces `Asia/Kolkata` future-slot rules and concurrency-safe conflict checking against overlapping `approved` bookings so concurrent conflicting approvals are rejected with **HTTP `409 Conflict`**.
5. **Availability Refresh & Self-Cancellation:** Updated slot availability is returned whenever clients fetch or refresh availability. Users (including admins acting on their own bookings) can cancel only their own bookings (`status: 'cancelled'`), freeing an approved slot for future availability queries.

---

## 8. Development Roadmap

- **Phases 1, 2, 3, 4, and 5 (Complete & Verified):** Foundation, environment/DB setup, revised models, centralized error handling, 15-resource & admin seeders, authentication & RBAC APIs, admin user approval management APIs, resource management APIs, and 85 passing backend tests.
- **Phase 6:** Booking management, slot availability, admin approval and double-booking prevention
- **Phase 7:** Frontend development
- **Phase 8:** Integration, security and testing
- **Phase 9:** Deployment
- **Phase 10:** Documentation and final submission
