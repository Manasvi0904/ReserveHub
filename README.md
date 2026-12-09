# ReserveHub

**Smart Resource Reservation System** — A full-stack MERN application designed for browsing shared organizational resources (meeting rooms, seminar halls, and computer labs), checking availability, reserving fixed one-hour time slots, and managing bookings.

> **Current Development Status:** **Phase 1 Complete** — Project initialization, monorepo structure, React + Vite plain-CSS placeholder frontend, Express ES Module backend with `GET /api/health`, environment templates, `.gitignore`, and initial documentation. Authentication, database connectivity, resource CRUD, booking workflows, and dashboards are **not yet implemented** and belong to upcoming phases.

---

## Problem Statement

Organizations, academic institutions, and teams frequently share physical spaces and equipment such as meeting rooms, seminar halls, and computer labs. Manual scheduling via spreadsheets, emails, or verbal coordination often leads to:

- Double-bookings and scheduling conflicts
- Lack of centralized visibility into slot availability fetched from a backend source
- Difficulty tracking or cancelling upcoming reservations
- Administrative overhead when updating resource details or monitoring usage

## Proposed Solution

ReserveHub centralizes shared resource scheduling into a single role-based web application. Standard users will be able to inspect available resources, view fixed one-hour time slot availability for a selected date, and reserve or cancel bookings with backend conflict prevention. Administrators will be able to create, update, and deactivate resources while monitoring organizational reservations.

## Implemented vs. Planned Functionality

### Implemented in Phase 1
- Monorepo folder structure (`client/`, `server/`, `docs/`)
- React + Vite JavaScript frontend with React Router, Axios, Lucide React, and plain CSS (`variables.css`, `global.css`, `LandingPage.css`)
- Placeholder landing page displaying **ReserveHub** and **Smart Resource Reservation System**
- Express.js (ES Modules) backend separated into `app.js` and `server.js`, with JSON parsing, CORS (`http://localhost:5173`), and `GET /api/health`
- Environment variable templates (`.env.example`) and Git exclusion rules (`.gitignore`)
- Initial architecture documentation (`docs/architecture.md`) and empty Code0 experience template (`docs/code0-experience.md`)

### Planned Features (Future Phases — Not Yet Implemented)
- **Database Integration (Phase 2):** Local MongoDB connection via Mongoose and schemas for users, resources, and bookings
- **Authentication & Authorization:** JWT bearer-token authentication and `bcryptjs` password hashing with `user` and `admin` roles
- **Resource Catalog:** Browse and filter shared resources (meeting rooms, seminar halls, computer labs)
- **One-Hour Slot Availability & Booking:** View open and reserved one-hour slots per resource and date, reserve slots, and prevent double bookings
- **Booking Management:** View personal reservations and cancel active bookings
- **Admin Management & Dashboards:** Create, edit, and deactivate resources and monitor all organizational bookings

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React.js (Vite), Plain CSS (CSS variables, Flexbox, Grid), React Router, Axios, Lucide React |
| Backend | Node.js, Express.js (ES Modules) |
| Database | Local MongoDB with Mongoose *(planned for Phase 2; driver installed, connection not yet configured)* |
| Authentication | JWT (`Bearer` token) & `bcryptjs` *(planned for future phase)* |
| Language | JavaScript |
| Version Control | Git & GitHub |

## Project Structure

> **Note:** Empty directories listed below (`components/`, `context/`, `layouts/`, `services/`, `utils/`, `config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `scripts/`, `tests/`, `validators/`) are planned placeholders for upcoming phases. Because Git does not track empty directories, they may not appear in a fresh Git clone until files are added to them.

```text
reservehub/
├── client/                 # React + Vite frontend
│   ├── public/
│   ├── src/
│   │   ├── components/     # Reusable UI components (future phases)
│   │   ├── context/        # React context providers (future phases)
│   │   ├── layouts/        # Page layout wrappers (future phases)
│   │   ├── pages/          # Route-level page components
│   │   │   ├── LandingPage.jsx
│   │   │   └── LandingPage.css
│   │   ├── services/       # Axios API client and service modules (future phases)
│   │   ├── styles/         # Global plain CSS and CSS variables
│   │   │   ├── variables.css
│   │   │   └── global.css
│   │   ├── utils/          # Client helper utilities (future phases)
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/                 # Node.js + Express backend
│   ├── config/             # Database and environment configuration (Phase 2)
│   ├── controllers/        # Route request handlers (future phases)
│   ├── middleware/         # Auth, validation, and error middleware (future phases)
│   ├── models/             # Mongoose schemas and models (future phases)
│   ├── routes/             # Express API route definitions (future phases)
│   ├── scripts/            # Seed and maintenance scripts (future phases)
│   ├── services/           # Business logic layer (future phases)
│   ├── tests/              # Backend tests (future phases)
│   ├── validators/         # Request validation rules (future phases)
│   ├── app.js              # Express app setup (CORS, JSON, /api/health)
│   ├── server.js           # HTTP server entry point
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── architecture.md     # Proposed system architecture, roles, and booking workflow
│   └── code0-experience.md # Template for recording actual Code0 development activities
├── .gitignore
└── README.md
```

## Prerequisites

- **Node.js** (`22.12+` within the Node 22 release line, or **Node.js 24 LTS**, compatible with the installed Vite version)
- **npm** (v9+ recommended)
- **MongoDB** (local Community Server — required starting Phase 2)

## Installation & Running Instructions (Phase 1)

### 1. Clone the repository

```bash
git clone https://github.com/Manasvi0904/ReserveHub.git
cd ReserveHub
```

### 2. Configure environment variables

Copy the example environment files into local `.env` files:

**macOS / Linux / Git Bash:**

```bash
# Backend
cp server/.env.example server/.env

# Frontend
cp client/.env.example client/.env
```

**Windows Command Prompt (CMD):**

```cmd
copy server\.env.example server\.env
copy client\.env.example client\.env
```

Default values:

- `server/.env`: `PORT=5000`, `MONGO_URI=mongodb://127.0.0.1:27017/reservehub`, `CLIENT_URL=http://localhost:5173`
- `client/.env`: `VITE_API_URL=http://localhost:5000/api`

### 3. Install dependencies

Use `npm ci` for reproducible dependency installation from the existing `package-lock.json` files:

```bash
# Install backend dependencies
cd server
npm ci

# Install frontend dependencies
cd ../client
npm ci
```

*(Note: On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`.)*

### 4. Run the applications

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

Start the frontend development server (from `client/`):

```bash
npm run dev
```

Open `http://localhost:5173` in your browser to view the ReserveHub placeholder landing page.
