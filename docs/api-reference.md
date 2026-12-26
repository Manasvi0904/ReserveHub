# ReserveHub REST API Reference

Base URL (local development): `http://localhost:5000/api`

Protected endpoints require an HTTP `Authorization` header using a case-insensitive Bearer token scheme:

```http
Authorization: Bearer <jwt>
```

Error responses use consistent JSON:

```json
{
  "success": false,
  "message": "Human-readable error description"
}
```

Validation errors (`400`) and duplicate-key conflicts (`409`) may also include `errors: [{ "field": "...", "message": "..." }]`. JSON bodies exceeding `16kb` return `413 Payload Too Large` (`{ "success": false, "message": "Request payload is too large" }`).

---

## Health Endpoint

### `GET /api/health`
Public endpoint checking Express and MongoDB connection state without exposing database credentials.

- `200 OK` (when `mongoose.connection.readyState === 1`):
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
- `503 Service Unavailable`: `{ "success": false, "status": "degraded", ... }` when MongoDB is disconnected.

---

## Authentication (`/api/auth`)

### `POST /api/auth/register`
Public registration is permitted only for `faculty` and `club_head`. New accounts always start with `approvalStatus: "pending"` and do not receive a JWT. Rate-limited to **5 requests per IP per 15 minutes**.

**Validation Rules:**
- Rejects `role: "admin"` and client-supplied administrative fields (`approvalStatus`, `reviewedBy`, `reviewedAt`, `rejectionReason`) with `403`.
- Password must be `8` characters minimum and at most `72` UTF-8 bytes; hashed with `bcryptjs` (`10` salt rounds).
- Requires `name` (`2–100`), valid `email`, `institutionalId` (`1–50`), `department` (`1–100`), and `clubName` (`1–100`, required for `club_head` only).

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

**Status Codes:**
- `201 Created`: Account created with `approvalStatus: "pending"`.
- `400 Bad Request`: Missing/invalid fields, weak or `> 72`-byte password, non-string types, or unsupported role (`student`, `user`, etc.).
- `403 Forbidden`: Public `admin` registration attempt or client-supplied administrative fields.
- `409 Conflict`: Email already registered.
- `429 Too Many Requests`: Registration rate limit exceeded (`5` requests per IP per `15` minutes).

---

### `POST /api/auth/login`
Authenticates credentials and issues an `HS256` JWT (requiring a valid `exp` claim) only when `approvalStatus === "approved"`. Rate-limited to **10 requests per IP per 15 minutes**.

**Request:**
```json
{
  "email": "priya.nair@college.edu",
  "password": "<strong-password>"
}
```

**Status Codes:**
- `200 OK`: Returns `{ "success": true, "message": "Login successful", "token": "<jwt>", "user": { ... } }` (without `password`).
- `400 Bad Request`: Missing, malformed, or non-string `email`/`password`.
- `401 Unauthorized`: Generic `"Invalid email or password"` for unknown email or wrong password.
- `403 Forbidden`: Account `approvalStatus` is `"pending"` or `"rejected"` (evaluated after credential verification).
- `429 Too Many Requests`: Login rate limit exceeded (`10` requests per IP per `15` minutes).

---

### `POST /api/auth/forgot-password`
Public password recovery request endpoint. Generates a 32-byte cryptographically random reset token, stores only its SHA-256 hash (`resetPasswordTokenHash`) with a **15-minute** expiration timestamp (`resetPasswordExpiresAt`), and dispatches the reset URL (`<CLIENT_URL>/reset-password?token=<rawToken>`) via configurable SMTP (`Nodemailer`). Rate-limited to **5 requests per IP per 15 minutes**.

**Security & Anti-Enumeration Rules:**
- Returns the exact same HTTP `200` generic confirmation whether the email is registered or not, **and even if SMTP delivery fails** (in which case the failing token hash is atomically rolled back using `{ _id, resetPasswordTokenHash }` without disrupting newer concurrent recovery requests, and a redacted error is logged internally).
- Unknown accounts execute equivalent dummy SHA-256 token hashing plus a `200ms` non-test response floor to reduce timing side channels.
- Strictly accepts only `{ "email": "..." }`; rejects unexpected keys or invalid email formats with `400`.

**Request:**
```json
{
  "email": "priya.nair@college.edu"
}
```

**Status Codes:**
- `200 OK`: `{ "success": true, "message": "If an account with that email exists, a password reset link has been sent." }`
- `400 Bad Request`: Missing, invalid, non-string `email`, or unexpected request body fields.
- `429 Too Many Requests`: Forgot-password rate limit exceeded (`5` requests per IP per `15` minutes).

---

### `POST /api/auth/reset-password`
Public single-use password reset completion endpoint. Hashes the submitted 64-character hex `token` with SHA-256 and atomically matches an unexpired record (`resetPasswordExpiresAt > now`) via `findOneAndUpdate`, updating the bcrypt (`10` rounds) password hash, incrementing `tokenVersion` by `1` to invalidate all prior JWTs, and unsetting `resetPasswordTokenHash` and `resetPasswordExpiresAt`. Rate-limited to **10 requests per IP per 15 minutes**.

**Validation & Security Rules:**
- Enforces the password policy (`8` characters minimum, `72` UTF-8 bytes maximum via `Buffer.byteLength`).
- Rejects client-supplied administrative fields (`approvalStatus`, `reviewedBy`, `reviewedAt`, `rejectionReason`, `role`) with `403`, and unexpected fields with `400`.
- Single-use and concurrency-safe: expired, malformed, or already-consumed tokens return `400`; existing `role` and `approvalStatus` (`pending`, `approved`, `rejected`) remain unchanged.

**Request:**
```json
{
  "token": "<64-hex-character-reset-token>",
  "password": "<new-strong-password-8-to-72-utf8-bytes>"
}
```

**Status Codes:**
- `200 OK`: `{ "success": true, "message": "Password has been reset successfully. You can now log in with your new password." }`
- `400 Bad Request`: Invalid, expired, consumed, or malformed `token`; invalid password policy; or unexpected request body fields.
- `403 Forbidden`: Client attempted to supply administrative fields or `role`.
- `429 Too Many Requests`: Reset-password rate limit exceeded (`10` requests per IP per `15` minutes).

---

### `GET /api/auth/me`
Protected endpoint returning the authenticated user's live MongoDB profile sanitized without `password`, `_id`, or `__v`.

**Status Codes:**
- `200 OK`: `{ "success": true, "user": { "id": "...", "name": "...", "email": "...", "role": "...", "approvalStatus": "approved", ... } }`.
- `401 Unauthorized`: Missing/malformed `Authorization` header, invalid/expired token, missing `exp` claim, stale `tokenVersion` invalidated by password reset, or deleted user.
- `403 Forbidden`: User's current database `approvalStatus` is not `"approved"`.

---

## Admin User Management (`/api/admin/users`)

Requires `admin` authentication (`protect` + `authorizeRoles('admin')`). Scoped to `faculty` and `club_head` accounts (`admin` records are excluded from listing and return `403` on detail/approval endpoints). Rejects unexpected query/body keys with `400`.

| Method & Path | Query / Body | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET /api/admin/users` | Optional `?approvalStatus=pending\|approved\|rejected`, `?role=faculty\|club_head` | List managed user accounts | `200`, `400`, `401`, `403` |
| `GET /api/admin/users/:id` | Param `:id` (`ObjectId`) | Inspect single managed user profile | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/admin/users/:id/approve` | Empty body or `{}` | Atomically approve a `pending` account (`reviewedBy`, `reviewedAt`) | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/admin/users/:id/reject` | Optional `{ "rejectionReason": "..." }` (`1–500` chars) | Atomically reject a `pending` account | `200`, `400`, `401`, `403`, `404`, `409` |

Repeated or invalid status transitions (e.g., approving an already approved/rejected user) return `409 Conflict`.

---

## Admin Analytics (`/api/admin/analytics`)

Requires `admin` authentication (`protect` + `authorizeRoles('admin')`).

### `GET /api/admin/analytics`
Runs parallel MongoDB aggregations across resources, bookings, non-admin users (`faculty`, `club_head`), and top 5 resources ranked by `approved` booking count.

**`200 OK` Response Example:**
```json
{
  "success": true,
  "analytics": {
    "resources": { "total": 15, "active": 14, "inactive": 1 },
    "bookings": {
      "total": 4,
      "byStatus": {
        "pending": 1,
        "approved": 2,
        "rejected": 0,
        "cancelled": 1,
        "completed": 0
      }
    },
    "users": { "total": 5, "pending": 1, "approved": 3, "rejected": 1 },
    "topResources": [
      {
        "resourceId": "65f1a2b3c4d5e6f7a8b9c0d1",
        "name": "Executive Conference Hall",
        "category": "conference-room",
        "capacity": 30,
        "isActive": true,
        "approvedBookings": 2
      }
    ]
  }
}
```

**Status Codes:** `200 OK`, `401 Unauthorized`, `403 Forbidden`.

---

## Resource Management (`/api/resources`)

Requires authentication (`protect`). Read endpoints allow approved `admin`, `faculty`, and `club_head`; write endpoints require `admin`. Permanent resource deletion is not implemented; resources are deactivated via status toggles instead.

**Supported Categories:** `meeting-room`, `conference-room`, `study-room` *(used for placement training)*, `laboratory`, `seminar-hall`, `auditorium`, `classroom`, `equipment`, `other`.

**Validation & Visibility Rules:**
- Rejects duplicate query parameters, array/object query values, unexpected fields, floats/zero/negative capacities (`capacity` must be integer `>= 1`), and non-boolean `isActive` payloads with `400`.
- Active-only visibility (`isActive: true`) is enforced in MongoDB queries for `faculty` and `club_head`. Passing `?isActive=...` as a non-admin returns `403`; requesting an inactive resource ID as a non-admin returns `404`.

| Method & Path | Access | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET /api/resources` | Approved users & `admin` | List resources (`?category=...`; admin-only `?isActive=true\|false`) | `200`, `400`, `401`, `403` |
| `GET /api/resources/:id` | Approved users & `admin` | Get resource details (`404` for non-admins if inactive) | `200`, `400`, `401`, `403`, `404` |
| `POST /api/resources` | `admin` only | Create resource (`name`, `description`, `category`, `capacity`, optional `isActive`) | `201`, `400`, `401`, `403` |
| `PATCH /api/resources/:id` | `admin` only | Partially update `name`, `description`, `category`, or `capacity` (rejects `{}` and `isActive`) | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/resources/:id/status` | `admin` only | Idempotently set `{ "isActive": true \| false }` | `200`, `400`, `401`, `403`, `404` |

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

---

## Resource Availability & Alternative Suggestions (`/api/resources/:id/availability*`)

Requires authentication (`protect`) and approved `admin`, `faculty`, or `club_head` access. All availability uses **`Asia/Kolkata` (`UTC+05:30`)** with `12` daily 1-hour slots between **`08:00` and `20:00` IST**. Only `approved` bookings block `isAvailable`; `pending` requests do not reserve resources. No private requester identity details are returned.

| Method & Path | Query Params | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET /api/resources/:id/availability` | `date=YYYY-MM-DD` *(required)* | Daily `12`-slot IST availability (`isAvailable`, `isPast`) | `200`, `400`, `401`, `403`, `404` |
| `GET /api/resources/:id/availability/week` | `date=YYYY-MM-DD` *(required)* | Monday–Sunday (`7` days × `12` slots) availability for the week containing `date`; rejects completely elapsed past weeks with `400` | `200`, `400`, `401`, `403`, `404` |
| `GET /api/resources/:id/availability/suggestions` | `date=YYYY-MM-DD`, `startHour` (`8–19`), `durationHours` (`1–8`, `startHour + durationHours <= 20`) | Returns up to `3` open non-elapsed consecutive slot blocks on `date` first (sorted by closest hour distance), then the next `7` calendar days | `200`, `400`, `401`, `403`, `404` |

For inactive resources, non-admins receive `404 Resource not found` and admins receive `400 Resource is currently inactive`.

**Weekly Response Structure (`200 OK`):**
```json
{
  "success": true,
  "resource": { "id": "...", "name": "Meeting Room A", "category": "meeting-room", "capacity": 6, "isActive": true },
  "date": "2026-12-20",
  "weekStart": "2026-12-14",
  "weekEnd": "2026-12-20",
  "timezone": "Asia/Kolkata",
  "days": [
    {
      "date": "2026-12-14",
      "slots": [
        { "startHour": 8, "endHour": 9, "label": "08:00 - 09:00", "startTime": "...", "endTime": "...", "isAvailable": false, "isPast": true }
      ]
    }
  ]
}
```

**Suggestions Response Structure (`200 OK`):**
```json
{
  "success": true,
  "resource": { "id": "...", "name": "Meeting Room A", "category": "meeting-room", "capacity": 6, "isActive": true },
  "timezone": "Asia/Kolkata",
  "requested": { "date": "2026-12-20", "startHour": 14, "endHour": 16, "durationHours": 2 },
  "suggestions": [
    {
      "date": "2026-12-20",
      "startHour": 16,
      "endHour": 18,
      "durationHours": 2,
      "label": "16:00 - 18:00",
      "startTime": "...",
      "endTime": "..."
    }
  ]
}
```

---

## Booking Lifecycle (`/api/bookings`)

Requires authentication (`protect`).

**Booking Validation & Conflict Rules:**
- Slots must use strict ISO-8601 timestamps with explicit offsets, exact-hour boundaries in `08:00–20:00` IST on a single IST date, future start times, and **`1` to `8` consecutive hours** (`MAX_BOOKING_HOURS = 8`).
- `purpose` is required, trimmed, and `1–500` characters. Optional `adminNote` on approve/reject is trimmed and `1–500` characters.
- Multiple different users may submit overlapping `pending` requests for open slots; overlapping `pending` requests by the same user for the same resource are rejected (`409`).
- Concurrent conflicting `pending` submissions and concurrent conflicting `approve` mutations are prevented by atomic `findOneAndUpdate` guards and MongoDB partial unique multikey `slotStarts` indexes (`409 Conflict`).

| Method & Path | Access | Purpose | Status Codes |
| --- | --- | --- | --- |
| `POST /api/bookings` | `faculty`, `club_head` (`admin` -> `403`) | Submit a future `1–8`h `pending` request (`resourceId`, `startTime`, `endTime`, `purpose`) | `201`, `400`, `401`, `403`, `404`, `409` |
| `GET /api/bookings/my` | `faculty`, `club_head`, `admin` | List caller's own bookings (optional `?status=pending\|approved\|rejected\|cancelled\|completed`) | `200`, `400`, `401`, `403` |
| `GET /api/bookings` | `admin` only | List all bookings (optional `?status`, `?resourceId`, `?userId`, `?startDate`, `?endDate`) | `200`, `400`, `401`, `403` |
| `GET /api/bookings/:id` | `admin` or booking owner | View single booking (`403` for non-owners) | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/bookings/:id/approve` | `admin` only | Atomically approve a `pending` future booking on an active resource (optional `adminNote`) | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/bookings/:id/reject` | `admin` only | Atomically reject a `pending` booking (optional `adminNote`) | `200`, `400`, `401`, `403`, `404`, `409` |
| `PATCH /api/bookings/:id/cancel` | Booking owner only | Cancel own future `pending` or `approved` booking (`403` for non-owners; frees approved slots immediately) | `200`, `400`, `401`, `403`, `404`, `409` |

---

## Admin Booking CSV Export (`/api/admin/bookings`)

Requires `admin` authentication (`protect` + `authorizeRoles('admin')`). Mounted before `/api/bookings` so `/export` never conflicts with dynamic `/:id` booking routes.

### `GET /api/admin/bookings/export`
Exports all bookings matching active filters (sorted by `startTime` descending, then `createdAt` descending) as a downloadable UTF-8 CSV without pagination caps.

**Supported Query Filters (All Optional):**
- `status`: One of `pending`, `approved`, `rejected`, `cancelled`, `completed`.
- `resourceId`: Valid 24-character MongoDB `ObjectId`.
- `userId`: Valid 24-character MongoDB `ObjectId`.
- `startDate` / `endDate`: Valid `YYYY-MM-DD` `Asia/Kolkata` calendar dates (`startTime >= YYYY-MM-DDT00:00:00.000+05:30` and `startTime <= YYYY-MM-DDT23:59:59.999+05:30`).

**Validation & Security Rules:**
- Rejects unexpected parameters, duplicate query arrays, non-strings, invalid IDs/statuses/calendar dates, and reversed ranges (`startDate > endDate`) with HTTP `400`.
- Rejects unauthenticated callers (`401`) and non-admin or unapproved accounts (`403`).
- Omits emails, institutional IDs, passwords, `tokenVersion`, and reset token hashes (populating only `userId.name`, `userId.role`, `resourceId.name`, and `reviewedBy.name`).
- Protects against CSV formula injection (CWE-1236) by prefixing `'` before cells beginning with `=`, `+`, `-`, `@`, `\t`, `\r`, or any leading whitespace/control characters followed by those tokens, and applies RFC 4180 quoting (`""` quote doubling for `,`, `"`, `\n`, `\r`).

**Response Headers (`200 OK`):**
- `Content-Type: text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="reservehub-bookings-YYYY-MM-DD.csv"`
- `Access-Control-Expose-Headers: Content-Disposition` *(enabled via CORS so browser Axios clients read the filename)*

**Exported CSV Columns (`13`):**
`Booking ID`, `Resource Name`, `Requester Name`, `Requester Role`, `Booking Date (IST)`, `Start Time (IST)`, `End Time (IST)`, `Duration (Hours)`, `Purpose`, `Status`, `Reviewed By`, `Reviewed At (IST)`, `Admin Note`

**Empty Result Behavior:** When zero bookings match the supplied filters, returns HTTP `200 OK` with `text/csv; charset=utf-8` headers and a valid header-only CSV (`1` header row, `0` data rows).

**Request Examples:**
```json
// POST /api/bookings
{
  "resourceId": "65f1a2b3c4d5e6f7a8b9c0d1",
  "startTime": "2026-12-20T09:00:00+05:30",
  "endTime": "2026-12-20T11:00:00+05:30",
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

## In-App Notifications (`/api/notifications`)

Requires authentication and account approval (`protect` on all `/api/notifications*` routes). Available to approved `faculty`, `club_head`, and `admin` users. Pending/rejected accounts receive `403 Forbidden`, unauthenticated requests receive `401 Unauthorized`, and all queries/mutations are strictly scoped server-side to `req.user._id`.

**Supported Event Types & Recipient Routing:**
- To approved `admin` accounts: `account_registration` *(new public `faculty` or `club_head` signup)*, `booking_requested` *(new pending booking)*, `booking_cancelled` *(owner cancels a booking)*.
- To target requester (`faculty` / `club_head` / `admin`): `account_approved`, `account_rejected`, `booking_approved`, `booking_rejected`.

| Method & Path | Query Params / Path Params | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET /api/notifications` | Optional `?page` (`1..10000`, default `1`), `?limit` (`1..50`, default `10`; React bell uses `8`), `?unreadOnly=true\|false` (default `false`) | List caller's notifications sorted newest-first (`createdAt: -1, _id: -1`) with unread count & pagination metadata | `200`, `400`, `401`, `403` |
| `GET /api/notifications/unread-count` | None | Return caller's live `{ unreadCount }` badge counter | `200`, `401`, `403` |
| `PATCH /api/notifications/:id/read` | Param `:id` (`ObjectId`) | Mark a single notification as read (idempotent `200`; verifies ownership) and return updated `unreadCount` | `200`, `400`, `401`, `403`, `404` |
| `PATCH /api/notifications/read-all` | None | Mark all unread notifications for the caller as read (`updateMany`) and return `{ modifiedCount, unreadCount }` | `200`, `401`, `403` |

**Validation & Authorization Rules:**
- `GET /api/notifications` rejects unexpected query keys, duplicate parameter arrays, non-string values, non-positive/out-of-range integers (`page > 10000` or `limit > 50`), and invalid `unreadOnly` strings with `400 Bad Request`.
- `PATCH /api/notifications/:id/read` rejects malformed `ObjectId` params (`400`), returns `404 Notification not found` if missing or deleted concurrently, and returns `403` if the notification belongs to another `recipientId`.

**`GET /api/notifications` Response Example (`200 OK`):**
```json
{
  "success": true,
  "notifications": [
    {
      "id": "65f1a2b3c4d5e6f7a8b9c0e2",
      "recipientId": "65f1a2b3c4d5e6f7a8b9c0d0",
      "type": "booking_approved",
      "title": "Booking Approved",
      "message": "Your booking for Smart Computing Lab on 2026-12-28 (09:00–11:00 IST) has been approved. Note: Projector and lab stations confirmed",
      "relatedEntity": {
        "entityType": "booking",
        "entityId": "65f1a2b3c4d5e6f7a8b9c0d9"
      },
      "isRead": false,
      "createdAt": "2026-12-26T10:15:00.000Z",
      "updatedAt": "2026-12-26T10:15:00.000Z"
    }
  ],
  "unreadCount": 1,
  "pagination": {
    "page": 1,
    "limit": 8,
    "total": 1,
    "totalPages": 1,
    "hasMore": false
  }
}
```

**`GET /api/notifications/unread-count` (`200 OK`):** `{ "success": true, "unreadCount": 1 }`

**`PATCH /api/notifications/:id/read` (`200 OK`):** `{ "success": true, "notification": { ... "isRead": true, "readAt": "..." }, "unreadCount": 0 }`

**`PATCH /api/notifications/read-all` (`200 OK`):** `{ "success": true, "modifiedCount": 3, "unreadCount": 0 }`
