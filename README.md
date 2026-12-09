# ReserveHub

**Smart College Resource Reservation and Approval Management System** — A full-stack MERN application for managing shared college resources (meeting rooms, conference rooms, study rooms for placement training, laboratories, seminar halls, auditoriums, classrooms, equipment, and multipurpose spaces), checking availability, submitting one-hour booking requests, and coordinating administrator approvals.

> **Current Development Status:** **Phase 1 & Phase 2 Complete (Revised & Verified)** — The monorepo, React + Vite plain-CSS placeholder frontend (verified lint + production build), validated environment configuration, MongoDB connection, revised `User`/`Resource`/`Booking` Mongoose models, centralized error handling, database-aware `GET /api/health`, idempotent 15-resource seeder, and 38 automated backend tests (`38 passed, 0 failed, 0 skipped` across 5 suites) are implemented and verified. Phases 3–10 (authentication, account approval APIs, resource CRUD, booking request/approval endpoints, conflict-prevention logic, and frontend feature UI) are **planned and not yet implemented**.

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
- **Administrators** (provisioned internally, never via public registration) manage user account approvals (`pending`, `approved`, `rejected`), manage resources, and review booking requests (`pending`, `approved`, `rejected`) while preventing concurrent conflicting approvals.

## Implemented vs. Planned Functionality

### Implemented (Phase 1 & Phase 2)
- **Monorepo & Frontend Scaffold (Phase 1):** React + Vite JavaScript frontend (`client/`) with React Router, Axios, Lucide React, plain CSS (`variables.css`, `global.css`, `LandingPage.css`), and a placeholder landing page on strict port `5173`. Verified clean `oxlint` (`0 warnings, 0 errors`) and `vite build`.
- **Validated Environment Configuration (`server/config/env.js`):** Centralized `dotenv` loading and startup validation for `MONGO_URI` (required), `PORT` (`1–65535`, default `5000`), `NODE_ENV` (default `development`), and `CLIENT_URL` (explicit valid HTTP/HTTPS origin required in `production`; defaults to `http://localhost:5173` in non-production; rejects wildcards, paths, queries, and credentials).
- **MongoDB Connection & Startup Flow (`server/config/db.js`, `server/server.js`):** Async Mongoose connection with credential-sanitized error propagation; Express starts listening only after MongoDB connects and exits non-zero on startup failure.
- **Implemented Mongoose Models & Indexes (`server/models/`):**
  - `User`: `name`, `email` (unique, lowercase, trimmed), `password` (`select: false`), `role` (required, no default, enum `['club_head', 'faculty', 'admin']`), `approvalStatus` (`['pending', 'approved', 'rejected']`, default `'pending'`), `institutionalId` & `department` (required for `faculty` and `club_head`), `clubName` (required for `club_head` only), optional `reviewedBy`/`reviewedAt`/`rejectionReason`, `timestamps`, and `{ approvalStatus: 1, role: 1 }` index.
  - `Resource`: `name`, `description`, `category` (9 categories: `meeting-room`, `conference-room`, `study-room` for placement training, `laboratory`, `seminar-hall`, `auditorium`, `classroom`, `equipment`, `other`; error message derived from `RESOURCE_CATEGORIES`), integer `capacity >= 1`, `isActive` (default `true`), `timestamps`, and `{ category: 1, isActive: 1 }` index.
  - `Booking`: `userId` (`ref: 'User'`), `resourceId` (`ref: 'Resource'`), `startTime`, `endTime` (`endTime > startTime`), required non-empty trimmed `purpose`, `status` (`['pending', 'approved', 'rejected', 'cancelled', 'completed']`, default `'pending'`), optional `reviewedBy`/`reviewedAt`/`adminNote`, `timestamps`, and conflict/history indexes.
- **Centralized Error Handling (`server/utils/AppError.js`, `server/middleware/errorMiddleware.js`):** `notFound` (`404`) and `errorHandler` handling `AppError`, Mongoose `ValidationError` (`400`), `CastError` (`400`), MongoDB duplicate key `11000` (`409`), malformed JSON (`400`), and safe unexpected `500` responses with credential-redacted server logs.
- **Database-Aware Health API (`GET /api/health`):** Reports `200` (`ok`) when MongoDB is connected or `503` (`degraded`) when disconnected, including `success`, `status`, `message`, `database`, `uptime`, and `timestamp`.
- **Idempotent Resource Seed Script (`server/scripts/seed.js`):** Non-destructive seeding of **15 sample resources** (`14` active across all 9 categories including study rooms for placement training, and `1` inactive `Maintenance Room`) via `npm run seed`, with a `NODE_ENV=production` guard and guaranteed connection cleanup. Repeat execution verified idempotent (`0 inserted, 15 skipped`).
- **Automated Backend Test Suite (`server/tests/`):** **38 tests across 5 suites** (`38 passed, 0 failed, 0 skipped`) using `node:test`, `node:assert/strict`, native `fetch`, and an isolated `reservehub_test` database.
- **CodeZero-Assisted Reviews & Hardening:**
  - Activity 1 ([docs/code0-experience.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/code0-experience.md), [docs/evidence/activity-01-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/evidence/activity-01-review.md)): Implemented hardening for findings `H3`, `M7`, and `M8`.
  - Activity 2 ([docs/activity-02-review.md](file:///c:/Users/manas/OneDrive/Desktop/reservehub/docs/activity-02-review.md)): Verified follow-up findings (`C1`, `H3`, `H4`, `M3`, `M4`, `M10`), documented false positives and deferred items, and applied accepted fix `M4` in `Resource.js`.

### Planned Roadmap (Phases 3–10 — Not Yet Implemented)
- **Phase 3:** Authentication and role-based authorization (`bcryptjs` password hashing, JWT bearer tokens, public registration for `faculty`/`club_head` only, no public `admin` registration, `approvalStatus` login enforcement).
- **Phase 4:** Admin account verification and user management (reviewing `pending` accounts with fictional institutional verification records, `approved`/`rejected` transitions).
- **Phase 5:** Resource management and availability (admin CRUD, active/inactive status, one-hour slot availability fetched from backend).
- **Phase 6:** Booking management, admin approval and double-booking prevention (direct `pending` request submission with required `purpose`, `approved` slots blocking conflicts while `pending` requests do not reserve resources, concurrency-safe conflict prevention on admin approval, self-cancellation).
- **Phase 7:** Frontend development (React + Plain CSS pages for auth, dashboards, resource browsing, booking requests, and admin approvals).
- **Phase 8:** Integration, security and testing (NoSQL-injection sanitization, validation middleware, end-to-end verification).
- **Phase 9:** Deployment.
- **Phase 10:** Documentation and final submission.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React.js (Vite), Plain CSS (CSS variables, Flexbox, Grid), React Router, Axios, Lucide React |
| Backend | Node.js, Express.js v5 (ES Modules) |
| Database | Local MongoDB with Mongoose |
| Testing | Node.js built-in test runner (`node:test`), `node:assert/strict`, native `fetch` |
| Authentication | JWT (`Bearer` token) & `bcryptjs` *(planned for Phase 3)* |
| Language | JavaScript |
| Version Control | Git & GitHub |

## Project Structure

> **Note:** Empty directories listed below (`components/`, `context/`, `layouts/`, `services/`, `utils/` on the client; `controllers/`, `routes/`, `services/`, `validators/` on the server) are planned placeholders for upcoming phases. Because Git does not track empty directories, they may not appear in a fresh Git clone until files are added to them.

```text
reservehub/
├── client/                     # React + Vite frontend
│   ├── public/
│   ├── src/
│   │   ├── components/         # Reusable UI components (planned)
│   │   ├── context/            # React context providers (planned)
│   │   ├── layouts/            # Page layout wrappers (planned)
│   │   ├── pages/              # Route-level page components
│   │   │   ├── LandingPage.jsx
│   │   │   └── LandingPage.css
│   │   ├── services/           # Axios API client and service modules (planned)
│   │   ├── styles/             # Global plain CSS and CSS variables
│   │   │   ├── variables.css
│   │   │   └── global.css
│   │   ├── utils/              # Client helper utilities (planned)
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
│   │   └── env.js              # Centralized dotenv loading & env validation
│   ├── controllers/            # Route request handlers (planned)
│   ├── middleware/
│   │   └── errorMiddleware.js  # notFound (404) & centralized errorHandler
│   ├── models/
│   │   ├── Booking.js          # Booking Mongoose schema & indexes
│   │   ├── Resource.js         # Resource Mongoose schema & indexes
│   │   └── User.js             # User Mongoose schema & indexes
│   ├── routes/                 # Express API route definitions (planned)
│   ├── scripts/
│   │   └── seed.js             # Idempotent 15-resource seeder
│   ├── services/               # Business logic layer (planned)
│   ├── tests/                  # Automated backend tests (node:test)
│   │   ├── api.test.js
│   │   ├── booking.model.test.js
│   │   ├── db.integration.test.js
│   │   ├── resource.model.test.js
│   │   └── user.model.test.js
│   ├── utils/
│   │   └── AppError.js         # Operational error class
│   ├── validators/             # Request validation rules (planned)
│   ├── app.js                  # Express app setup (CORS, JSON, /api/health, errors)
│   ├── server.js               # HTTP server startup after DB connection
│   ├── .env.example
│   ├── package-lock.json
│   └── package.json
├── docs/
│   ├── evidence/
│   │   └── activity-01-review.md
│   ├── activity-02-review.md   # Verification of CodeZero findings & Resource M4 fix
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
```

- `MONGO_URI` is always required and must be non-empty.
- `PORT` must be an integer from `1` to `65535` (defaults to `5000` if omitted).
- `NODE_ENV` defaults to `development`.
- `CLIENT_URL` defaults to `http://localhost:5173` in non-production, **must be explicitly configured when `NODE_ENV=production`**, and must be a valid HTTP/HTTPS origin without wildcards, paths, queries, or credentials.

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

### 5. Run and verify the applications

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

Open `http://localhost:5173` in your browser to view the ReserveHub placeholder landing page.

Verify frontend linting and production build (from `client/`):

```bash
npm run lint    # oxlint: 0 warnings, 0 errors
npm run build   # vite build -> dist/
```

### 6. Run automated backend tests

From `server/` (with local MongoDB running on `127.0.0.1:27017`):

```bash
cd server
npm test
```

- Uses `node --test tests/*.test.js` (`node:test`, `node:assert/strict`, native `fetch`).
- Integration tests target a dedicated **`reservehub_test`** database and drop it before/after running, leaving the `reservehub` development database untouched.
- Latest verified test run: **38 passed, 0 failed, 0 skipped** across **5 suites**.
