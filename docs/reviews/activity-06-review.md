# Activity 6: Phase 6 Booking Management Review & Verification Evidence

- **Date:** 2026-12-10
- **Development Phase:** Phase 6 (Booking Management & Slot Availability)
- **Review Scope:**
  - `server/models/Booking.js`
  - `server/utils/slotTime.js`
  - `server/validators/bookingValidator.js`
  - `server/services/bookingService.js`
  - `server/controllers/bookingController.js`
  - `server/routes/bookingRoutes.js`
  - `server/routes/resourceRoutes.js` (`GET /:id/availability`)
  - `server/app.js` (`/api/bookings` mounting)
  - `server/server.js` (startup index initialization)
  - `server/middleware/errorMiddleware.js` (error shape / production stack handling check)
  - `server/tests/booking.model.test.js`, `server/tests/db.integration.test.js`, `server/tests/bookings.test.js`

---

## 1. CodeZero Review Summary & Source-Code Verification

CodeZero Activity 6 reported **11 findings** across `F1`–`F10` (splitting `F8` into `F8a` and `F8b`). Independent inspection of the full route–validator–controller–service–model call chain established:

- **7 False Positives:** `F1`, `F2`, `F3`, `F4`, `F7`, `F8a`, `F10`
- **2 Intentional Design Decisions:** `F8b`, `F9`
- **2 Confirmed Defects (Fixed):** `F5`, `F6`

| ID | Reported Severity | CodeZero Claim | Verification Result | Exact Source Evidence | Action Taken |
| --- | --- | --- | --- | --- | --- |
| **F1** | Critical | `POST /api/bookings` allegedly lacks `authorizeRoles('faculty', 'club_head')`. | **False Positive** | `server/routes/bookingRoutes.js` lines 23–25 (`router.use(protect)` and `authorizeRoles('faculty', 'club_head')`). | None |
| **F2** | High | `Booking` allegedly lacks a partial unique index preventing concurrent approved bookings. | **False Positive** | `server/models/Booking.js` lines 78–84 (`{ resourceId: 1, startTime: 1 }`, `unique: true`, `partialFilterExpression: { status: 'approved' }`) and `bookingService.js` catching `11000` -> `409`. | None |
| **F3** | High | Timestamp validation allegedly fails to enforce operating hours and future slots. | **False Positive** | `bookingValidator.js` lines 106–109 and `slotTime.js` lines 100–129 enforce exact IST hour alignment, 1-hour duration, `08:00–20:00` IST operating hours, and `startTime > now`. | None |
| **F4** | Medium | Availability allegedly ignores resource `isActive`. | **False Positive** | `bookingService.js` lines 115–126 return `404` to non-admins and `400` to admins for inactive resources. | None |
| **F5** | Medium | Concurrent duplicate `pending` submissions are not prevented at the DB level. | **Confirmed Defect** | `bookingService.js` previously relied only on a service-level `findOne` pre-check without a DB partial unique constraint for `status: 'pending'`. | **Fixed** |
| **F6** | Medium | Booking indexes may not be initialized before the server accepts requests. | **Confirmed Defect** | `server/server.js` previously awaited only `connectDB()` before calling `app.listen()`, leaving index creation asynchronous in Mongoose. | **Fixed** |
| **F7** | High | Booking approval allegedly lacks an atomic `pending`-status condition. | **False Positive** | `bookingService.js` lines 289–302 use `Booking.findOneAndUpdate({ _id: bookingId, status: 'pending' }, ...)`. | None |
| **F8a** | Medium | Booking cancellation allegedly lacks ownership validation. | **False Positive** | `bookingService.js` lines 357–380 verify `existing.userId.toString() !== requesterId` (`403`) and include `userId: requesterId` in the atomic `findOneAndUpdate` filter. | None |
| **F8b** | Low | `purpose` validation does not enforce semantic meaning. | **Intentional Design** | `bookingValidator.js` lines 111–120 require non-empty trimmed text (`1–500` chars); a semantic whitelist is excluded by project rules. | Retained |
| **F9** | Low | Resource deactivation is allowed when `approved` bookings exist. | **Intentional Design** | `resourceService.js` preserves existing bookings on deactivation; `approveBooking` blocks approving pending bookings on inactive resources (`409`). | Retained |
| **F10** | Low | Booking responses, error shapes, and production stack handling may be inconsistent. | **False Positive** | Controllers match Phases 3–5 `{ success: true, ... }` shapes; `errorMiddleware.js` returns `{ success: false, message }` and logs stacks only to server console when `NODE_ENV !== 'production'`. | None |

---

## 2. Corrections Applied & Files Modified

Before adding the new pending partial unique index, a read-only check on the local `reservehub` development database confirmed `0` booking documents and `0` conflicting records (`dupApprovedCount: 0`, `dupPendingCount: 0`).

1. **Database-Level Duplicate Pending Protection (`F5`):**
   - **[server/models/Booking.js](../../server/models/Booking.js):** Added partial unique index `{ userId: 1, resourceId: 1, startTime: 1 }` with `{ unique: true, partialFilterExpression: { status: 'pending' } }` alongside the approved-slot partial unique index `{ resourceId: 1, startTime: 1 }`. Multiple *different* users can still submit `pending` requests for the same slot, while same-user concurrent duplicates are blocked by MongoDB.
   - **[server/services/bookingService.js](../../server/services/bookingService.js):** Wrapped `Booking.create(...)` in `createBookingRequest` to catch duplicate-key error `11000` and return HTTP `409 Conflict`.
2. **Explicit Startup Index Initialization (`F6`):**
   - **[server/server.js](../../server/server.js):** Added `await Promise.all([User.init(), Resource.init(), Booking.init()]);` after `await connectDB()` and before `app.listen(env.port)`. Confirmed via a live startup test on `reservehub_test` that `hasApprovedPartial: true` and `hasPendingPartial: true` exist in MongoDB before HTTP requests are served.
3. **Updated & New Automated Tests:**
   - **[server/tests/booking.model.test.js](../../server/tests/booking.model.test.js):** Updated `Booking.schema.indexes()` assertion for all 4 indexes.
   - **[server/tests/db.integration.test.js](../../server/tests/db.integration.test.js):** Verified MongoDB creation of both partial unique indexes and `11000` enforcement for duplicate same-user `pending` and duplicate `approved` bookings.
   - **[server/tests/bookings.test.js](../../server/tests/bookings.test.js):** Added concurrent duplicate-pending `Promise.all` test (`201` + `409`, `1` pending booking in DB, while another user can still submit `201`) alongside the concurrent conflicting approval test (`200` + `409`, `1` approved booking in DB).

---

## 3. Final Automated & End-to-End Verification Results

> **Verification Method Note:** The 16 E2E scenarios and MongoDB inspections below were executed programmatically using native `fetch` and Mongoose against an isolated `reservehub_e2e_verify` database. Separately, the first **2 manual Postman checks** (active resource availability and faculty booking creation) were completed manually. It is not claimed that all 16 checks were executed manually in Postman or MongoDB Compass.

### Automated Backend Suite (`npm.cmd test` in `server/` on `reservehub_test`)
- **Suites:** `14` (`14` passed)
- **Total Tests:** `94` (`94` passed, `0` failed, `0` skipped, `exit code 0`, `38235.182ms`)
- Preserved/updated all Phase 1–5 suites plus `db.integration.test.js` (`5` tests) and `bookings.test.js` (`8` tests).

### Live HTTP E2E Scenarios (`16/16 PASSED` against spawned `node server.js` on `reservehub_e2e_verify`)
1. Active resource availability — `200` (`12` IST slots `08:00–20:00`)
2. Faculty booking creation — `201` (`status: 'pending'`)
3. Duplicate pending request by same faculty — `409`
4. Club head requests the same slot — `201` (`status: 'pending'`)
5. Faculty views only personal bookings (`/api/bookings/my`) — `200` (`count: 1`)
6. Admin views all bookings (`/api/bookings`) — `200` (`count: 2`)
7. Admin approves faculty booking — `200` (`status: 'approved'`, `reviewedBy` & `reviewedAt` recorded)
8. Admin attempts conflicting approval on club head booking — `409`
9. Approved slot becomes unavailable in availability query — `200` (`isAvailable: false`)
10. Faculty cancels own approved booking — `200` (`status: 'cancelled'`)
11. Cancelled slot becomes available again — `200` (`isAvailable: true`)
12. Admin rejects club head booking — `200` (`status: 'rejected'`, `adminNote` recorded)
13. Faculty checks inactive resource availability — `404`
14. Non-owner attempts cancellation — `403`
15. Admin attempts booking creation — `403`
16. Owner and admin booking detail access — `200` / `200` (`user.password` omitted)

### Direct MongoDB Record & Index Verification (`reservehub_e2e_verify.bookings`)
- Confirmed `3` persisted documents with exact statuses (`cancelled`, `rejected`, `pending`), UTC instants matching IST slots (`T03:30:00.000Z–T04:30:00.000Z` for `09:00–10:00` IST; `T05:30:00.000Z–T06:30:00.000Z` for `11:00–12:00` IST), valid ObjectId `userId`/`resourceId` refs, and `reviewedBy`/`reviewedAt` audit fields on reviewed documents.
- Confirmed `hasApprovedPartialUniqueIndex: true`, `hasPendingPartialUniqueIndex: true`, and `duplicateApprovedConflicts: 0`. Dropped `reservehub_e2e_verify` cleanly afterward.

---

## 4. Remaining Limitations & Verdict

- **Remaining Limitations:**
  - Standalone local MongoDB lacks multi-document replica-set transactions, leaving a narrow cross-collection race window between verifying `resource.isActive` and approving a `Booking` if a resource is deactivated concurrently with an approval.
  - Automatic `completed` status transitions for past approved bookings and notifications remain deferred.
  - Local socket/MongoDB execution requires bypassing terminal sandbox restrictions on this Windows host.
- **Final Review Verdict:** **PASS** — Both confirmed CodeZero defects (`F5`, `F6`) are fixed and verified, all `94` automated tests across `14` suites pass, and `16/16` live HTTP E2E scenarios plus MongoDB index/record checks pass cleanly.
