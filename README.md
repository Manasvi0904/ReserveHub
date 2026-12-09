# ReserveHub

**Smart Resource Reservation System** — A full-stack MERN application designed for browsing shared organizational resources (meeting rooms, conference rooms, study rooms, equipment, and collaboration/training spaces), checking availability, reserving fixed one-hour time slots, and managing bookings.

> **Current Development Status:** **Phase 2 Complete (Backend & Database Foundation)** — Phase 1 monorepo/frontend placeholder setup plus Phase 2 MongoDB connectivity, validated environment configuration, `User`/`Resource`/`Booking` Mongoose models, centralized error handling, database-aware `GET /api/health`, idempotent resource seeding, and an automated backend test suite (`33 passed, 0 failed, 0 skipped`). Authentication, password hashing, resource CRUD routes, booking endpoints, conflict-prevention logic, and frontend integration are **not yet implemented** and belong to upcoming phases.

---

## Problem Statement

Organizations, academic institutions, and teams frequently share physical spaces and equipment such as meeting rooms, conference rooms, study rooms, and audio-visual equipment. Manual scheduling via spreadsheets, emails, or verbal coordination often leads to:

- Double-bookings and scheduling conflicts
- Lack of centralized visibility into slot availability fetched from a backend source
- Difficulty tracking or cancelling upcoming reservations
- Administrative overhead when updating resource details or monitoring usage

## Proposed Solution

ReserveHub centralizes shared resource scheduling into a single role-based web application. Standard users will be able to inspect available resources, view fixed one-hour time slot availability for a selected date, and reserve or cancel bookings with backend conflict prevention. Administrators will be able to create, update, and deactivate resources while monitoring organizational reservations.

## Implemented vs. Planned Functionality

### Implemented (Phase 1 & Phase 2)
- **Monorepo & Frontend Scaffold (Phase 1):** React + Vite JavaScript frontend (`client/`) with React Router, Axios, Lucide React, plain CSS (`variables.css`, `global.css`, `LandingPage.css`), and a placeholder landing page on strict port `5173`.
- **Validated Environment Configuration (`server/config/env.js`):** Centralized `dotenv` loading and startup validation for `MONGO_URI` (required), `PORT` (`1–65535`, default `5000`), `NODE_ENV` (default `development`), and `CLIENT_URL` (explicit valid HTTP/HTTPS origin required in `production`; defaults to `http://localhost:5173` in non-production; rejects wildcards, paths, queries, and credentials).
- **MongoDB Connection & Startup Flow (`server/config/db.js`, `server/server.js`):** Async Mongoose connection with credential-sanitized error propagation; Express starts listening only after MongoDB connects and exits non-zero on startup failure.
- **Mongoose Models & Indexes (`server/models/`):**
  - `User`: normalized email, role enum (`user`, `admin`), `password` excluded by default (`select: false`), `timestamps`.
  - `Resource`: `name`, `description`, `category` (`meeting-room`, `conference-room`, `study-room`, `equipment`, `other`), integer `capacity >= 1`, `isActive`, `timestamps`, and `{ category: 1, isActive: 1 }` index.
  - `Booking`: `userId` (`ref: 'User'`), `resourceId` (`ref: 'Resource'`), `startTime`, `endTime` (`endTime > startTime`), `status` (`confirmed`, `cancelled`, `completed`), `timestamps`, and compound indexes for conflict queries and booking history.
- **Centralized Error Handling (`server/utils/AppError.js`, `server/middleware/errorMiddleware.js`):** `notFound` (`404`) and `errorHandler` handling `AppError`, Mongoose `ValidationError` (`400`), `CastError` (`400`), MongoDB duplicate key `11000` (`409`), malformed JSON (`400`), and safe unexpected `500` responses with credential-redacted server logs.
- **Database-Aware Health API (`GET /api/health`):** Reports `200` (`ok`) when MongoDB is connected or `503` (`degraded`) when disconnected, including `success`, `status`, `message`, `database`, `uptime`, and `timestamp`.
- **Idempotent Resource Seed Script (`server/scripts/seed.js`):** Non-destructive seeding of 11 sample resources (10 active, 1 inactive `Maintenance Room`) via `npm run seed`, with a `NODE_ENV=production` guard and guaranteed connection cleanup.
- **Automated Backend Test Suite (`server/tests/`):** 33 tests across 5 suites using `node:test`, `node:assert/strict`, native `fetch`, and an isolated `reservehub_test` database (`33 passed, 0 failed, 0 skipped`).
- **CodeZero-Assisted Review & Hardening:** Conducted a read-only CodeZero review recorded in [docs/code0-experience.md](docs/code0-experience.md) and [docs/evidence/activity-01-review.md](docs/evidence/activity-01-review.md), then implemented selected findings (`H3`, `M7`, `M8`) for production `CLIENT_URL` validation and connection error propagation.

### Planned Features (Future Phases — Not Yet Implemented)
- **Authentication & Authorization:** Registration/login routes, `bcryptjs` password hashing (`pre('save')` or service hashing), and JWT bearer-token middleware with `user` and `admin` roles
- **Resource API & Catalog UI:** CRUD endpoints and frontend browsing/filtering for shared resources
- **One-Hour Slot Availability & Booking API:** Availability computation, fixed one-hour slot reservations, `Asia/Kolkata` timezone/past-slot validation, and concurrency-safe double-booking prevention
- **Booking Management & Admin Views:** User booking history, self-cancellation (`confirmed` -> `cancelled`), and admin resource management / all-bookings monitoring
- **API Input Security & Sanitizers:** Request validators and NoSQL-injection sanitization middleware

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React.js (Vite), Plain CSS (CSS variables, Flexbox, Grid), React Router, Axios, Lucide React |
| Backend | Node.js, Express.js v5 (ES Modules) |
| Database | Local MongoDB with Mongoose |
| Testing | Node.js built-in test runner (`node:test`), `node:assert/strict`, native `fetch` |
| Authentication | JWT (`Bearer` token) & `bcryptjs` *(planned for future phase)* |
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
│   │   └── User.js             # User Mongoose schema
│   ├── routes/                 # Express API route definitions (planned)
│   ├── scripts/
│   │   └── seed.js             # Idempotent sample resource seeder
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
│   ├── architecture.md         # Backend/frontend architecture, schemas & planned workflows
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

- Inserts 11 sample resources (`10` active, `1` inactive `Maintenance Room`) matching `(name, category)`.
- Safe to run multiple times without duplicating sample records or modifying existing user-created resources.
- Refuses to execute when `NODE_ENV=production`.

### 5. Run the applications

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

### 6. Run automated backend tests

From `server/` (with local MongoDB running on `127.0.0.1:27017`):

```bash
cd server
npm test
```

- Uses `node --test tests/*.test.js` (`node:test`, `node:assert/strict`, native `fetch`).
- Integration tests target a dedicated **`reservehub_test`** database and drop it before/after running, leaving the `reservehub` development database untouched.
- Latest verified test run: **33 passed, 0 failed, 0 skipped** across **5 suites**.
