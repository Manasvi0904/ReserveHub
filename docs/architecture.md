# ReserveHub Architecture

This document describes the architecture for **ReserveHub**, covering the implemented Phase 1 frontend scaffold, the implemented Phase 2 backend/database foundation, and the planned domain workflows for upcoming phases.

> **Implementation Scope:**
> - **Implemented (Phases 1–2):** React + Vite plain-CSS landing shell, centralized environment validation (`server/config/env.js`), Mongoose connection (`server/config/db.js`), server startup orchestration (`server/server.js`), Express app + `GET /api/health` (`server/app.js`), `User`/`Resource`/`Booking` models (`server/models/`), centralized error handling (`AppError`, `errorMiddleware`), idempotent resource seeding (`server/scripts/seed.js`), and 33 automated tests (`server/tests/`).
> - **Planned (Future Phases):** Password hashing, authentication/RBAC routes, resource CRUD endpoints, booking endpoints, `Asia/Kolkata` slot-availability validation, concurrency-safe double-booking prevention, and frontend feature pages.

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
- **`src/pages/`** *(placeholder implemented)*: Route-level views with co-located plain CSS (`LandingPage.jsx` and `LandingPage.css`); future pages include Login/Register, Resource Catalog, Slot Availability & Booking, My Bookings, and Admin Dashboard.
- **`src/layouts/`**, **`src/components/`**, **`src/context/`**, **`src/services/`**, **`src/utils/`** *(planned)*: Structural shells, reusable UI components, auth context, Axios API modules using `VITE_API_URL`, and client formatting helpers.

---

## 3. Backend Architecture (`server/`)

The backend uses Node.js and Express.js v5 with ES Modules (`"type": "module"`).

### Startup & Configuration Flow *(Implemented)*

1. **`config/env.js`**:
   - Loads `server/.env` via `dotenv.config({ path: ..., quiet: true })`.
   - Validates `MONGO_URI` (required non-empty string), `PORT` (integer `1–65535`, default `5000`), `NODE_ENV` (default `'development'`), and `CLIENT_URL` (required explicit HTTP/HTTPS origin without wildcards, paths, queries, or credentials when `NODE_ENV=production`; defaults to `'http://localhost:5173'` otherwise).
   - Fails fast with exit code `1` and safe error messages (no secret values logged) on invalid configuration; exports a frozen `env` object.
2. **`config/db.js`**:
   - [`connectDB`](file:///c:/Users/manas/OneDrive/Desktop/reservehub/server/config/db.js) connects via `mongoose.connect(env.mongoUri)`, logs the connected database name, masks any URI credentials in connection errors, logs the sanitized message, and **rethrows** errors so callers control cleanup and exit behavior.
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

- **`routes/`**, **`controllers/`**, **`services/`**, **`validators/`**, and auth/RBAC **`middleware/`** will be added in upcoming phases for `/api/auth`, `/api/resources`, and `/api/bookings`.

---

## 4. Database Architecture (MongoDB + Mongoose)

### Implemented Schemas & Relationships (`server/models/`)

1. **`User` (`server/models/User.js`)**
   - `name`: `String`, required, trimmed, `minlength: 2`, `maxlength: 100`.
   - `email`: `String`, required, `unique: true`, `lowercase: true`, trimmed, regex-validated.
   - `password`: `String`, required, `select: false` *(password hashing via `bcryptjs` planned before registration is implemented)*.
   - `role`: `String`, `enum: ['user', 'admin']`, `default: 'user'`.
   - `timestamps: true` (`createdAt`, `updatedAt`).

2. **`Resource` (`server/models/Resource.js`)**
   - `name`: `String`, required, trimmed, `minlength: 2`, `maxlength: 100` *(not globally unique)*.
   - `description`: `String`, required, trimmed, `maxlength: 500`.
   - `category`: `String`, required, `enum: ['meeting-room', 'conference-room', 'study-room', 'equipment', 'other']`.
   - `capacity`: `Number`, required, `min: 1`, integer validated (`Number.isInteger`).
   - `isActive`: `Boolean`, `default: true`.
   - `timestamps: true`.
   - **Index:** Compound `{ category: 1, isActive: 1 }` for filtered catalog queries.

3. **`Booking` (`server/models/Booking.js`)**
   - `userId`: `ObjectId` (`ref: 'User'`), required *(many-to-one relationship to `User`)*.
   - `resourceId`: `ObjectId` (`ref: 'Resource'`), required *(many-to-one relationship to `Resource`)*.
   - `startTime`: `Date`, required *(historical dates allowed at schema level; future-slot rules belong to the service layer)*.
   - `endTime`: `Date`, required, validated strictly `> startTime`.
   - `status`: `String`, `enum: ['confirmed', 'cancelled', 'completed']`, `default: 'confirmed'`.
   - `timestamps: true`.
   - **Indexes:**
     - `{ resourceId: 1, status: 1, startTime: 1, endTime: 1 }` to support conflict-lookup queries.
     - `{ userId: 1, startTime: -1 }` to support user booking history queries.

*(Note: Mongoose `ref` declarations and query indexes do not by themselves enforce referenced-document existence or prevent overlapping time intervals; referential checks and concurrency-safe overlap prevention will be implemented in the booking service layer.)*

### Database Seeding (`server/scripts/seed.js`) *(Implemented)*

- Idempotently seeds 11 sample `Resource` documents (10 active, 1 inactive `Maintenance Room`) matched by `(name, category)` without deleting or modifying existing records.
- Refuses execution when `NODE_ENV=production` and closes the Mongoose connection in `finally` even on failures.

---

## 5. Automated Testing & Known Limitations

### Testing Architecture (`server/tests/`) *(Implemented)*

- Built with `node:test`, `node:assert/strict`, and native `fetch` (zero external test dependencies), executed via `npm test`:
  - `user.model.test.js`, `resource.model.test.js`, `booking.model.test.js`: In-memory schema validation and metadata/index checks.
  - `api.test.js`: Health endpoint (`503` disconnected, `200` connected), CORS headers, `404` route handling, `400` malformed JSON, and an isolated harness verifying `AppError` (`409`) and safe `500` responses.
  - `db.integration.test.js`: Persistence, `password` query exclusion, reference population, index creation, and duplicate email (`11000`) rejection against a dedicated **`reservehub_test`** database (dropped before/after runs so the `reservehub` development database is untouched).
- **Latest Verified Result:** **33 passed, 0 failed, 0 skipped** (5 suites).

### Known Testing Requirements & Limitations

- Local MongoDB must be running on `127.0.0.1:27017` for `npm run seed`, connected `/api/health` tests, and `db.integration.test.js`.
- `db.integration.test.js` creates and drops the dedicated `reservehub_test` database on each run.
- `User.password` currently stores whatever string is supplied in schema/integration tests (synthetic hash used in tests); `bcryptjs` hashing is not yet wired because registration is not implemented.
- Booking overlap/double-booking prevention, referential existence validation, and `Asia/Kolkata` timezone validation are not yet implemented.
- Custom `AppError` (`409`) and `500` responses are verified via an isolated test Express harness because only `/api/health` is mounted on `app.js` in Phase 2.

---

## 6. CodeZero Review & Hardening Summary

During Phase 2, a read-only architectural and security review was conducted using CodeZero ([docs/evidence/activity-01-review.md](docs/evidence/activity-01-review.md), logged in [docs/code0-experience.md](docs/code0-experience.md)). Selected findings were implemented and verified:

- **Implemented (`H3`, `M7`):** Enforced explicit, valid HTTP/HTTPS `CLIENT_URL` origins in production while rejecting wildcards, paths, queries, and credentials.
- **Implemented (`M8`):** Refactored `connectDB()` to propagate sanitized errors rather than calling `process.exit(1)`, allowing `server.js` to control startup failure exit codes and `seed.js` to run its `finally` cleanup block on connection errors.
- **Evaluated & Retained:** Existing `Booking` invalid-date `CastError` validation and `Resource` integer-capacity validation passed targeted regression tests and were left unchanged.
- **Deferred to Future Phases:** Password hashing (`H1`), NoSQL-injection sanitization (`H2`), double-booking concurrency protection (`M1`), and referential integrity checks (`M2`/`M3`).

---

## 7. Planned User Roles, Timezone & Booking Workflow *(Planned — Not Yet Implemented)*

### User Roles & Permissions *(Planned)*

| Capability | Standard User (`user`) | Administrator (`admin`) |
| --- | --- | --- |
| Browse active resources & details | Yes | Yes |
| Check one-hour slot availability | Yes | Yes |
| Reserve an available slot | Yes | Yes |
| View own bookings | Yes | Yes |
| Cancel own bookings | Yes | Yes |
| View all organizational bookings | No | Yes |
| Cancel other users' bookings | No | No |
| Create / update / deactivate resources | No | Yes |

### One-Hour Slot Booking Workflow *(Planned)*

1. **Timezone Standard:** All booking dates, fixed one-hour slots, and past-slot validations will consistently use **`Asia/Kolkata`**.
2. **Resource & Date Selection:** User selects an active resource and target date; frontend fetches availability from the backend (`GET /api/resources/:id/availability?date=YYYY-MM-DD`).
3. **Reservation & Conflict Prevention:** User submits a one-hour slot (`startTime` / `endTime`). The service layer will verify the resource is active, validate future slot boundaries in `Asia/Kolkata`, and apply concurrency-safe overlap checking (returning HTTP `409 Conflict` on conflicts).
4. **Availability Refresh & Cancellation:** Updated slot availability is returned whenever clients fetch or refresh availability. Users (including admins acting on their own bookings) can cancel only their own bookings (`status: 'cancelled'`), freeing the slot for future queries.
