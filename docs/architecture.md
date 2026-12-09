# ReserveHub Architecture

This document outlines the proposed architecture for **ReserveHub**, including the frontend, backend, database design, user roles, and fixed one-hour slot booking workflow.

> **Note:** In Phase 1, only the frontend placeholder shell and the Express `GET /api/health` endpoint are implemented. Database connectivity, authentication, resource CRUD, and booking workflows described below are architectural designs for upcoming phases.

---

## 1. System Overview

ReserveHub follows a decoupled client-server MERN architecture inside a single monorepo (`client/` and `server/`), communicating over RESTful JSON APIs with JWT bearer-token authentication (planned).

```text
+-------------------------+       HTTP/JSON (Axios)       +------------------------+       Mongoose        +-------------------+
|    React + Vite SPA     | <---------------------------> |  Express.js REST API   | <-------------------> |   Local MongoDB   |
| (Plain CSS, Router)     |  CORS + Bearer JWT (planned)  | (Controllers/Services) |                       |   (reservehub)    |
+-------------------------+                               +------------------------+                       +-------------------+
```

---

## 2. Frontend Architecture (`client/`)

The frontend is a Single-Page Application (SPA) built with React (JavaScript), Vite (configured on strict port `5173`), Plain CSS (CSS variables, Flexbox, and Grid), React Router, Axios, and Lucide React.

- **`src/styles/`**:
  - `variables.css`: Global CSS custom properties for colors, typography, spacing, border radii, and shadows.
  - `global.css`: Base element reset, typography defaults, and shared Flexbox/Grid layout classes.
- **`src/pages/`**: Route-level views with co-located plain CSS stylesheets (currently `LandingPage.jsx` and `LandingPage.css`; future pages include Login/Register, Resource Catalog, Slot Availability & Booking, My Bookings, and Admin Dashboard).
- **`src/layouts/`**: Shared structural shells (future public, user, and admin layouts).
- **`src/components/`**: Reusable UI components (future resource cards, one-hour time-slot grid, status badges, modals).
- **`src/context/`**: Global state providers (future authentication context storing JWT/user session).
- **`src/services/`**: Centralized Axios instance configured with `VITE_API_URL` and domain-specific API modules (`authService`, `resourceService`, `bookingService`).
- **`src/utils/`**: Date/time slot formatting helpers and validation utilities.

---

## 3. Backend Architecture (`server/`)

The backend uses Node.js and Express.js with ES Modules, separating application configuration (`app.js`) from server startup (`server.js`).

- **`app.js`**: Initializes Express, configures CORS for `CLIENT_URL` (without cookie credentials, as JWT bearer tokens will be passed in the `Authorization` header), parses JSON payloads (`express.json()`), and mounts API routes (currently `GET /api/health`).
- **`server.js`**: Loads environment variables via `dotenv/config` and starts the HTTP server on `PORT`.
- **`config/`**: Database connection setup (`connectDB` using `MONGO_URI=mongodb://127.0.0.1:27017/reservehub`) *(Phase 2)*.
- **`models/`**: Mongoose data models (`User`, `Resource`, `Booking`) *(planned)*.
- **`routes/`**: REST endpoints grouped by domain (`/api/auth`, `/api/resources`, `/api/bookings`) *(planned)*.
- **`controllers/`**: HTTP request/response handling, delegating business logic to services *(planned)*.
- **`services/`**: Core domain logic (slot availability calculation, conflict detection, booking creation/cancellation) *(planned)*.
- **`middleware/`**: JWT bearer-token verification, role authorization (`admin` vs. `user`), and centralized error handling *(planned)*.
- **`validators/`**: Input validation for request bodies and query parameters *(planned)*.
- **`scripts/` & `tests/`**: Database seeding scripts and automated API/service tests *(planned)*.

---

## 4. Proposed Database Architecture (MongoDB + Mongoose)

*(To be implemented starting Phase 2)*

### Collections

1. **`users`**
   - `name` (String, required)
   - `email` (String, required, unique)
   - `passwordHash` (String, required — hashed via `bcryptjs`)
   - `role` (String: `'user' | 'admin'`, default `'user'`)
   - `timestamps` (`createdAt`, `updatedAt`)

2. **`resources`**
   - `name` (String, required)
   - `type` (String: `'meeting_room' | 'seminar_hall' | 'computer_lab'`)
   - `description` (String)
   - `location` (String)
   - `capacity` (Number, required)
   - `amenities` (Array of Strings)
   - `isActive` (Boolean, default `true`)
   - `timestamps`

3. **`bookings`**
   - `resource` (ObjectId ref `Resource`, required)
   - `user` (ObjectId ref `User`, required)
   - `date` (String `YYYY-MM-DD`, required)
   - `startHour` (Number, integer representing 24h slot start, e.g., `9` for `09:00–10:00`, required)
   - `endHour` (Number, `startHour + 1`)
   - `purpose` (String)
   - `status` (String: `'confirmed' | 'cancelled'`, default `'confirmed'`)
   - `timestamps`

### Timezone, Integrity & Indexing *(Planned)*

- **Booking Timezone:** All booking dates, slot boundaries, and past-date/past-slot validations must consistently use the **`Asia/Kolkata`** timezone.
- **Double-Booking Prevention:** A partial unique compound index on `(resource, date, startHour)` where `status === 'confirmed'` prevents concurrent double bookings of the same one-hour slot at the database level, complementing service-level conflict checks. When a duplicate-key error occurs on concurrent booking attempts, the API will return **HTTP `409 Conflict`**.

---

## 5. User Roles & Permissions *(Planned)*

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

---

## 6. One-Hour Slot Booking Workflow *(Planned)*

1. **Resource Selection:** User browses available resources (e.g., meeting rooms, seminar halls, computer labs) and selects a specific resource.
2. **Date & Slot Inspection:** User picks a target date. The frontend requests availability for that resource and date (`GET /api/resources/:id/availability?date=YYYY-MM-DD`), evaluated against `Asia/Kolkata`.
3. **Slot Rendering:** The system displays fixed one-hour time slots (e.g., `09:00–10:00`, `10:00–11:00`, ..., `17:00–18:00`), marking already-confirmed or past slots (in `Asia/Kolkata`) as unavailable.
4. **Reservation Submission:** User selects an available one-hour slot, enters an optional booking purpose, and submits (`POST /api/bookings`).
5. **Server Validation & Conflict Check:**
   - Verify the resource exists and is active.
   - Verify the date and one-hour slot are valid and not in the past using `Asia/Kolkata`.
   - Check that no `confirmed` booking exists for the same `(resource, date, startHour)`.
   - Persist the booking; if a concurrent request triggers a database duplicate-key error on the partial unique index, return **HTTP `409 Conflict`**.
6. **Confirmation:** Booking is persisted with `status: 'confirmed'` and returned to the client. Updated slot availability is returned whenever clients fetch or refresh availability for that resource and date.
7. **Cancellation:** A user (including an administrator acting on their own reservation) cancels their own booking (`PATCH /api/bookings/:id/cancel`), updating `status` to `'cancelled'` and freeing the slot for future availability queries.
