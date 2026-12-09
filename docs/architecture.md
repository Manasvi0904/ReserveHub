# ReserveHub Architecture

This document describes the architecture for **ReserveHub**, a **college resource reservation and approval management system**, covering the implemented Phase 1–2 foundation and the planned Phase 3–10 workflows.

> **Implementation Scope:**
> - **Implemented (Phases 1–2):** React + Vite plain-CSS landing shell (lint & build verified), centralized environment validation (`server/config/env.js`), Mongoose connection (`server/config/db.js`), server startup orchestration (`server/server.js`), Express app + `GET /api/health` (`server/app.js`), revised `User`/`Resource`/`Booking` models (`server/models/`), centralized error handling (`AppError`, `errorMiddleware`), idempotent 15-resource seeder (`server/scripts/seed.js`), and 38 automated tests (`server/tests/`).
> - **Planned (Phases 3–10 — Not Yet Implemented):** Password hashing, JWT authentication, manual admin user verification endpoints, resource CRUD, booking request/approval endpoints, concurrency-safe double-booking prevention, `Asia/Kolkata` timezone validation, and frontend feature pages.

---

## 1. System Overview

ReserveHub follows a decoupled client-server MERN architecture inside a single monorepo (`client/` and `server/`), communicating over RESTful JSON APIs.

```text
+-------------------------+       HTTP/JSON (Axios)       +------------------------+       Mongoose        +-------------------+
|    React + Vite SPA     | <---------------------------> |  Express.js v5 API     | <-------------------> |   Local MongoDB   |
| (Plain CSS, Router)     |  CORS + Bearer JWT (planned)  | (AppError, Middleware) |                       |   (reservehub)    |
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
   - Validates `MONGO_URI` (required non-empty string), `PORT` (integer `1–65535`, default `5000`), `NODE_ENV` (default `'development'`), and `CLIENT_URL` (required explicit HTTP/HTTPS origin without wildcards, paths, queries, or credentials when `NODE_ENV=production`; defaults to `'http://localhost:5173'` otherwise).
   - Fails fast with exit code `1` and safe error messages (no secret values logged) on invalid configuration; exports a frozen `env` object.
2. **`config/db.js`**:
   - `connectDB()` connects via `mongoose.connect(env.mongoUri)`, logs the connected database name, masks any URI credentials in connection errors, logs the sanitized message, and **rethrows** errors so callers control cleanup and exit behavior.
3. **`server.js`**:
   - Imports `env`, `app`, and `connectDB`, awaits `connectDB()` inside `startServer()`, starts `app.listen(env.port)` only after MongoDB connects, and catches startup errors to exit with code `1`.
4. **`app.js`**:
   - Configures `cors({ origin: env.clientUrl })` (without cookie `credentials`, matching planned JWT bearer-token auth), `express.json()`, `GET /api/health`, `notFound`, and `errorHandler`.

### Health API (`GET /api/health`) *(Implemented)*

- Inspects `mongoose.connection.readyState`:
  - **Connected (`readyState === 1`):** Returns HTTP `200` with `{ success: true, status: 'ok', message: 'ReserveHub API is running', database: 'connected', uptime, timestamp }`.
  - **Not Connected (`readyState !== 1`):** Returns HTTP `503` with `{ success: false, status: 'degraded', message: 'ReserveHub API is unavailable: database not connected', database, uptime, timestamp }`.
- Exposes no database credentials, connection strings, or hostnames.

### Centralized Error-Handling Architecture *(Implemented)*

- **`utils/AppError.js`**: Extends native `Error` with `statusCode`, `status` (`'fail'` or `'error'`), and `isOperational: true` to separate predictable operational errors from unexpected bugs.
- **`middleware/errorMiddleware.js`**:
  - `notFound`: Forwards unmatched routes (`404`) as `AppError` using `req.method` and `req.path` (without echoing query strings).
  - `errorHandler(err, req, res, next)`:
    - Delegates to `next(err)` if `res.headersSent` is `true`.
    - Maps malformed JSON bodies (`SyntaxError`) to HTTP `400`.
    - Maps Mongoose `ValidationError` to HTTP `400` with safe `{ field, message }` entries (sanitizing nested `CastError` messages).
    - Maps Mongoose `CastError` to HTTP `400` (`Invalid <field> format`).
    - Maps MongoDB duplicate-key errors (`code === 11000`) to HTTP `409` exposing duplicate field names only (never duplicate values).
    - Maps `AppError` / operational errors to their `statusCode`.
    - Logs unexpected errors safely (redacting `mongodb://` / `mongodb+srv://` credentials and omitting stacks in `production`) and returns HTTP `500` `{ success: false, message: 'Internal server error' }`.

### Planned Backend Layers *(Not Yet Implemented)*

- **`routes/`**, **`controllers/`**, **`services/`**, **`validators/`**, and auth/RBAC **`middleware/`** will be added across Phases 3–6.

---

## 4. Database Architecture (MongoDB + Mongoose)

### Implemented Schemas & Relationships (`server/models/`)

1. **`User` (`server/models/User.js`)**
   - `name`: `String`, required, trimmed, `minlength: 2`, `maxlength: 100`.
   - `email`: `String`, required, `unique: true`, `lowercase: true`, trimmed, regex-validated.
   - `password`: `String`, required, `select: false` *(password hashing via `bcryptjs` planned for Phase 3)*.
   - `role`: `String`, required (no default), `enum: ['club_head', 'faculty', 'admin']` *(no regular student access)*.
   - `approvalStatus`: `String`, `enum: ['pending', 'approved', 'rejected']`, `default: 'pending'`.
   - `institutionalId`: `String`, trimmed, `maxlength: 50`, required when `role` is `'faculty'` or `'club_head'` *(fictional institutional IDs used for manual verification during the assessment demo)*.
   - `department`: `String`, trimmed, `maxlength: 100`, required when `role` is `'faculty'` or `'club_head'`.
   - `clubName`: `String`, trimmed, `maxlength: 100`, required when `role === 'club_head'` only.
   - Optional review fields: `reviewedBy` (`ObjectId` ref `'User'`), `reviewedAt` (`Date`), `rejectionReason` (`String`, trimmed, `maxlength: 500`).
   - `timestamps: true`.
   - **Indexes:** Unique `{ email: 1 }` and compound `{ approvalStatus: 1, role: 1 }`.

2. **`Resource` (`server/models/Resource.js`)**
   - `name`: `String`, required, trimmed, `minlength: 2`, `maxlength: 100` *(not globally unique)*.
   - `description`: `String`, required, trimmed, `maxlength: 500`.
   - `category`: `String`, required, `enum: ['meeting-room', 'conference-room', 'study-room', 'laboratory', 'seminar-hall', 'auditorium', 'classroom', 'equipment', 'other']` *(9 categories; includes `study-room` for placement training; validation message derived directly from `RESOURCE_CATEGORIES`)*.
   - `capacity`: `Number`, required, `min: 1`, integer validated (`Number.isInteger`).
   - `isActive`: `Boolean`, `default: true`.
   - `timestamps: true`.
   - **Index:** Compound `{ category: 1, isActive: 1 }`.

3. **`Booking` (`server/models/Booking.js`)**
   - `userId`: `ObjectId` (`ref: 'User'`), required *(many-to-one relationship to `User`)*.
   - `resourceId`: `ObjectId` (`ref: 'Resource'`), required *(many-to-one relationship to `Resource`)*.
   - `startTime`: `Date`, required *(historical dates allowed at schema level; future-slot rules belong to the service layer)*.
   - `endTime`: `Date`, required, validated strictly `> startTime`.
   - `purpose`: `String`, required, non-empty after `trim: true`, `maxlength: 500`.
   - `status`: `String`, `enum: ['pending', 'approved', 'rejected', 'cancelled', 'completed']`, `default: 'pending'` *(only `'approved'` bookings should block conflicting time slots in Phase 6)*.
   - Optional review fields: `reviewedBy` (`ObjectId` ref `'User'`), `reviewedAt` (`Date`), `adminNote` (`String`, trimmed, `maxlength: 500`).
   - `timestamps: true`.
   - **Indexes:** `{ resourceId: 1, status: 1, startTime: 1, endTime: 1 }` and `{ userId: 1, startTime: -1 }`.

*(Note: Mongoose `ref` declarations and query indexes do not by themselves enforce referenced-document existence or prevent overlapping time intervals; referential checks and concurrency-safe overlap prevention will be implemented in the booking service layer.)*

### Database Seeding (`server/scripts/seed.js`) *(Implemented)*

- Idempotently seeds **15 sample `Resource` documents** (`14` active across all 9 categories, including `Quiet Study Room` and `Group Study Room` for placement training, plus `1` inactive `Maintenance Room`) matched by `(name, category)` without deleting or modifying existing records.
- Verified idempotent on repeat runs (`0 inserted, 15 skipped`).
- Refuses execution when `NODE_ENV=production` and closes the Mongoose connection in `finally` even on failures.

---

## 5. Automated Testing & Known Limitations

### Testing Architecture (`server/tests/`) *(Implemented)*

- Built with `node:test`, `node:assert/strict`, and native `fetch` (zero external test dependencies), executed via `npm test`:
  - `user.model.test.js` (`10` tests): Role enum (`club_head`, `faculty`, `admin`), legacy/missing role rejection, `approvalStatus`, conditional `institutionalId`/`department`/`clubName` validation, `password` `select: false`, and indexes.
  - `resource.model.test.js` (`6` tests): All 9 categories, capacity (`0`/negative/fractional) rejections, `isActive` default, and index metadata.
  - `booking.model.test.js` (`11` tests): `pending` default, 5 statuses, legacy `'confirmed'` rejection, required/trimmed/non-empty `purpose`, `ObjectId` & date checks, historical dates, and compound indexes.
  - `api.test.js` (`7` tests): Health endpoint (`503` disconnected, `200` connected), CORS headers, `404` route handling, `400` malformed JSON, and an isolated harness verifying `AppError` (`409`) and safe `500` responses.
  - `db.integration.test.js` (`4` tests): Persistence of institutional/approval/purpose fields, `password` query exclusion, reference population, index creation (including `{ approvalStatus: 1, role: 1 }`), and duplicate email (`11000`) rejection against a dedicated **`reservehub_test`** database (dropped before/after runs so the `reservehub` development database is untouched).
- **Latest Verified Result:** **38 passed, 0 failed, 0 skipped** across **5 suites**.

### Known Testing Requirements & Limitations

- Local MongoDB must be running on `127.0.0.1:27017` for `npm run seed`, connected `/api/health` tests, and `db.integration.test.js`.
- `db.integration.test.js` creates and drops the dedicated `reservehub_test` database on each run.
- `User.password` currently stores whatever string is supplied in schema/integration tests (synthetic hash used in tests); `bcryptjs` hashing is deferred to Phase 3.
- Booking overlap/double-booking prevention, referential existence validation, and `Asia/Kolkata` timezone validation are not yet implemented.
- Custom `AppError` (`409`) and `500` responses are verified via an isolated test Express harness because only `/api/health` is mounted on `app.js` in Phase 2.

---

## 6. CodeZero Reviews & Hardening Summary

- **Activity 1 ([docs/code0-experience.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/code0-experience.md), [docs/evidence/activity-01-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-01-review.md)):**
  - **Implemented (`H3`, `M7`):** Enforced explicit, valid HTTP/HTTPS `CLIENT_URL` origins in production while rejecting wildcards, paths, queries, and credentials.
  - **Implemented (`M8`):** Refactored `connectDB()` to propagate sanitized errors rather than calling `process.exit(1)`, allowing `server.js` and `seed.js` to handle failures and `finally` cleanup cleanly.
  - **Deferred to Future Phases:** Password hashing (`H1`), NoSQL-injection sanitization (`H2`), double-booking concurrency protection (`M1`), and referential integrity checks (`M2`/`M3`).
- **Activity 2 ([docs/activity-02-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/activity-02-review.md)):**
  - Verified follow-up CodeZero findings against the working tree: confirmed `C1`, `H3`, `H4`, and `M10` as false positives / outdated or intentional dev defaults, deferred `M3` (`{ name, category }` uniqueness trade-off) to Phase 5, and **implemented accepted fix `M4`** in `server/models/Resource.js` (`Category must be one of: ${RESOURCE_CATEGORIES.join(', ')}`).

---

## 7. Planned User Roles, Approval & Booking Workflow *(Phases 3–6 — Not Yet Implemented)*

### Account Registration & Manual Admin Verification *(Phases 3–4)*

- **Supported Roles:** `faculty`, `club_head`, and `admin`. Regular student access is excluded.
- **Public Registration:** Open only to `faculty` and `club_head`. `admin` accounts cannot be created via public registration and will be provisioned internally.
- **Required Institutional Fields:** Both `faculty` and `club_head` must provide `institutionalId` and `department`; `club_head` must also provide `clubName`.
- **Manual Verification:** Newly registered accounts start with `approvalStatus: 'pending'` and cannot access protected application features until an `admin` manually verifies their fictional institutional details (for the assessment demonstration) and sets `approvalStatus` to `'approved'` (or `'rejected'`).

### User Roles & Permissions Matrix *(Planned)*

| Capability | Faculty (`faculty`, approved) | Club Head (`club_head`, approved) | Administrator (`admin`) |
| --- | --- | --- | --- |
| Register publicly (`pending` until approved) | Yes | Yes | No |
| Browse active resources & check slot availability | Yes | Yes | Yes |
| Submit booking requests (with required `purpose`) | Yes (direct to `admin`) | Yes (direct to `admin`) | Yes |
| View own booking history | Yes | Yes | Yes |
| Cancel own bookings | Yes | Yes | Yes |
| Approve / reject user registrations | No | No | Yes |
| Create / update / deactivate resources | No | No | Yes |
| View all booking requests & approve / reject them | No | No | Yes |
| Cancel other users' bookings | No | No | No |

### One-Hour Slot Request & Single-Level Approval Workflow *(Planned — Phases 5–6)*

1. **Timezone Standard:** All booking dates, fixed one-hour slots, and past-slot validations will consistently use **`Asia/Kolkata`**.
2. **Resource & Availability Check:** An approved `faculty` or `club_head` selects an active resource and target date. The frontend fetches slot availability from the backend (`GET /api/resources/:id/availability?date=YYYY-MM-DD`). Only **`approved`** bookings block time slots; **`pending`** requests do **not** reserve resources.
3. **Request Submission:** Requester selects an open one-hour slot (`startTime` / `endTime`), provides a required `purpose`, and submits a booking request directly to the `admin` (no multi-level approval). The request is stored with `status: 'pending'`.
4. **Admin Review & Concurrency-Safe Conflict Prevention:** The `admin` reviews `pending` requests and marks them `approved` or `rejected`. Before approving, the service enforces `Asia/Kolkata` future-slot rules and concurrency-safe conflict checking against overlapping `approved` bookings so concurrent conflicting approvals are rejected with **HTTP `409 Conflict`**.
5. **Availability Refresh & Self-Cancellation:** Updated slot availability is returned whenever clients fetch or refresh availability. Users (including admins acting on their own bookings) can cancel only their own bookings (`status: 'cancelled'`), freeing an approved slot for future availability queries.

---

## 8. Development Roadmap

- **Phase 1 & Phase 2 (Complete & Verified):** Project foundation, environment/DB setup, revised `User`/`Resource`/`Booking` models, centralized error handling, 15-resource idempotent seeder, and 38 automated backend tests.
- **Phase 3:** Authentication and role-based authorization
- **Phase 4:** Admin account verification and user management
- **Phase 5:** Resource management and availability
- **Phase 6:** Booking management, admin approval and double-booking prevention
- **Phase 7:** Frontend development
- **Phase 8:** Integration, security and testing
- **Phase 9:** Deployment
- **Phase 10:** Documentation and final submission
