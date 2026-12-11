# Activity 7: Phase 7 Frontend Review & Verification Evidence

- **Date:** 2026-12-10
- **Development Phase:** Phase 7 (Frontend Development and Backend Integration)
- **Review Scope:**
  - `client/src/App.jsx`, `client/src/main.jsx`
  - `client/src/context/authContext.js`, `client/src/context/AuthProvider.jsx`, `client/src/hooks/useAuth.js`
  - `client/src/services/apiClient.js`, `authService.js`, `adminUserService.js`, `resourceService.js`, `bookingService.js`
  - `client/src/components/routing/`, `components/common/`, `components/layout/`, `components/illustrations/`, `components/resources/`
  - `client/src/layouts/AuthLayout.jsx`, `client/src/layouts/DashboardLayout.jsx`
  - `client/src/pages/` (`LandingPage`, `LoginPage`, `RegisterPage`, `UserDashboardPage`, `ResourcesPage`, `ResourceBookingPage`, `MyBookingsPage`, `AdminDashboardPage`, `AdminUsersPage`, `AdminResourcesPage`, `AdminBookingsPage`, `NotFoundPage`)
  - `client/src/utils/dateTime.js`, `errorUtils.js`, `resourceMeta.js`
  - `client/src/styles/variables.css`, `global.css`

---

## 1. CodeZero Activity 7 Review Summary & Dispositions

CodeZero Activity 7 assessed the Phase 7 frontend implementation and reported **0 Critical, 0 High, 1 Medium, and 4 Low** findings (`F1`–`F5`). Every finding was verified against the actual source code across `client/` and `server/`:

| ID | Severity | File & Location | Reported Issue | Disposition | Exact Source Evidence & Decision Rationale |
| --- | --- | --- | --- | --- | --- |
| **F1** | Medium | `client/src/components/resources/ResourceCard.jsx:39-43` | `"Book Now"` `<Link>` rendered clickable even when `resource.isActive === false`. | **Accepted** | `ResourceCard.jsx:24` rendered `<StatusBadge status={resource.isActive ? 'active' : 'inactive'} />`, while lines `40-42` unconditionally rendered `<Link to={/resources/${resource.id}/book}>Book Now</Link>`. Although non-admin `GET /api/resources` already hides inactive resources in MongoDB, guarding `ResourceCard` defensively prevents broken navigation to `404`/`400` booking views. |
| **F2** | Low | `client/src/pages/AdminBookingsPage.jsx:54-68` | Silent `.catch(() => {})` on resource filter list load left admins without failure notice. | **Accepted** | `AdminBookingsPage.jsx:56-63` swallowed `resourceService.listResources()` rejections silently, leaving `#admin-booking-resource` with `"All Resources"` only and no user feedback or retry path. |
| **F3** | Low | `client/src/components/resources/ResourceFormModal.jsx:18-24` | New resource form defaults `capacity` to `'10'` and `isActive` to `true`. | **Rejected** | `ResourceFormModal.jsx:160-169` and `190-199` render visible, editable fields (`type="number" min={1} step={1}` and checkbox), validated on submit (`!Number.isInteger(parsedCapacity) \|\| parsedCapacity < 1`) and keyed per modal mode (`AdminResourcesPage.jsx:317`). Intentional UI defaults with validation, not a defect. |
| **F4** | Low *(trade-off)* | `client/src/context/AuthProvider.jsx:7-13`, `client/src/services/apiClient.js:18-24` | JWT persisted in `localStorage` and attached via Bearer header (XSS exposure). | **Deferred** | Explicitly documented in `AuthProvider.jsx:8-9` as an assessment-level SPA trade-off aligned with Bearer JWT CORS (`no credentials: true`). Deferred to production hardening (`HttpOnly` cookies with CSRF protection). |
| **F5** | Low | `client/src/pages/MyBookingsPage.jsx:193` | `isBookingCancellable(booking)` does not check `booking.userId === currentUser.id`. | **Rejected** | Verified across `MyBookingsPage.jsx:39,54`, `bookingService.js:13-21`, `bookingRoutes.js:26-31`, `bookingController.js:46-61`, and `server/services/bookingService.js:216-228,359-370`: `MyBookingsPage` exclusively queries `GET /api/bookings/my` scoped to `req.user._id`, and backend `PATCH /api/bookings/:id/cancel` strictly enforces ownership (`403`). Additional frontend ownership checks are redundant. |

---

## 2. Accepted Fixes Implemented (Step 7.8)

1. **`F1` — Defensive Inactive State on [client/src/components/resources/ResourceCard.jsx](../../client/src/components/resources/ResourceCard.jsx#L39-L49):**
   - Preserved `<Link to={/resources/${resource.id}/book} className="btn btn-primary btn-full">Book Now</Link>` when `resource.isActive` is truthy.
   - Rendered `<button type="button" className="btn btn-secondary btn-full" disabled>Unavailable</button>` when `!resource.isActive`, preserving card alignment and preventing navigation without modifying backend behavior.
2. **`F2` — Non-Blocking Resource-Filter Warning & Retry in [client/src/pages/AdminBookingsPage.jsx](../../client/src/pages/AdminBookingsPage.jsx#L24-L98) and [client/src/pages/AdminPages.css](../../client/src/pages/AdminPages.css#L56-L61):**
   - Added independent `resourceFilterWarning` and `isRetryingResources` state plus `formatResourceFilterWarning` so failures in `resourceService.listResources()` surface a non-blocking `warning` `AlertBanner` with a **Retry** button and dismiss control.
   - Kept `resourceFilterWarning` isolated from `error` and `preserveError` so booking approval `409 Conflict` alerts are preserved and the bookings table remains functional even when the filter list fails.
   - Added `handleRetryResources` to reload `resourceService.listResources()` and clear `resourceFilterWarning` upon recovery.

No backend source files were modified and no new dependencies were added.

---

## 3. Targeted Verification Results (Step 7.8)

Executed in an isolated verification setup (`reservehub_test` database, backend on port `5001`, verification proxy on port `5002`, Vite dev server on port `5173`) via real browser UI actions:

- **F1 Active Cards:** Verified `Seminar Hall A` and `Meeting Room A` rendered `Active` badges and clickable `Book Now` links (`/` -> `/resources/:id/book`).
- **F1 Inactive Fixture (`Category: Other Spaces`):** Controlled `?category=other` proxy response rendered `Collaboration Pod Fixture` (`Active`, clickable `Book Now` link) alongside `Deactivated Space Fixture` (`Inactive`, disabled `<button disabled>Unavailable</button>` with identical `559.2px × 586px` dimensions and no navigation on click).
- **F2 Simulated Failure & Retry (`/admin/bookings`):** First `GET /api/resources` returned simulated HTTP `500` (`"Simulated resource list error"`), rendering `"Unable to load resource filter options (Simulated resource list error). You can still review all bookings."` with a **Retry** button while both pending bookings loaded normally in the table. Clicking **Retry** cleared the warning and populated `#admin-booking-resource`.
- **Booking Conflict Alert Preservation:** Approving conflicting second booking for `Seminar Hall A` displayed red `[role="alert"]` `"This time slot is already booked by an approved reservation"` (`409`) and preserved it across table refresh.

---

## 4. Final Automated & Step 7.9 End-to-End Verification Results

### Frontend Quality Checks (`client/`)
- `npm.cmd run lint`: `Found 0 warnings and 0 errors.` (`43` files, `104` rules).
- `npm.cmd run build`: `vite build` succeeded (`2339` modules transformed in `1.95s`).

### Backend Regression Suite (`server/`)
- `npm.cmd test` (`node --test --test-concurrency=1 tests/*.test.js` on `reservehub_test`): **94 passed, 0 failed, 0 cancelled, 0 skipped** across **14 suites** (`28091.41ms`).

### Comprehensive Browser End-to-End Verification (`reservehub_phase7_e2e_verify`, Step 7.9)
- Isolated environment on port `5011` (`MONGO_URI=mongodb://127.0.0.1:27017/reservehub_phase7_e2e_verify`), proxy `5012`, and Vite `5173` (leaving host port `5000` `PID 9596` and `reservehub` dev data untouched).
- **46/46 Scenarios Passed (`0` failed, `0` unverified):**
  - **44 genuine live-backend browser scenarios** covering Landing (`/`), Faculty & Club Head registration + role-conditional validation (`clubName`), Login validation (`401` invalid, `403` pending/rejected, `200` approved/admin), reload session restoration, Logout, Admin User approval/rejection + reason + post-review login outcomes, Resource create/edit/deactivate/reactivate + category/search filtering + hidden inactive non-admin visibility (`404` on direct inactive `/book`), `Asia/Kolkata` 12-slot IST rendering (`Past`, `Available`, `Booked`), duplicate pending prevention (`409`), conflicting booking approval (`409`), booking rejection with `adminNote`, owner cancellation & availability restoration, unauthenticated & cross-role RBAC route blocking (`faculty`, `club_head`, `admin`), desktop (`1280x800`) + mobile (`390x844`) responsive grids, mobile sidebar drawer, horizontal table scroll, confirmation modals, empty/loading/error/success states, and `0` browser console / uncaught page errors.
  - **2 controlled proxy-fixture scenarios**: Scenario `39` (inactive `ResourceCard` disabled `Unavailable` CTA) and Scenario `40` (one-shot `500` resource-filter warning banner + `Retry` recovery on `/admin/bookings`).
- **Cleanup & Development DB Integrity:** Stopped temporary verification daemons, dropped `reservehub_phase7_e2e_verify` (`verifyDbStillExists: false`), and confirmed `reservehub` remained intact (`4` users, `16` resources with `15` active, `1` booking).

---

## 5. Review & Verification Limitations

- **`F4` Security Trade-off:** `localStorage` JWT storage remains active for this SPA assessment milestone; `HttpOnly` cookies + CSRF protection are deferred to production hardening.
- **Conference Room SVG Fallback:** [client/src/assets/resources/conference-room.svg](../../client/src/assets/resources/conference-room.svg) is used as a local SVG vector fallback for `conference-room` resources while the remaining 8 resource categories use `.jpg` photographs (`auditorium.jpg`, `classroom.jpg`, `equipment.jpg`, `laboratory.jpg`, `meeting-room.jpg`, `other.jpg`, `seminar-hall.jpg`, `study-room.jpg`). Image generation was intentionally not retried during verification cleanup.
- **Original UI Mockup Visual Comparison:** Exact pixel-by-pixel or visual diffing against the original reference mockup image provided in chat could not be automated or re-verified against repository files because the original reference mockup image is not stored in the repository.
- **Windows Sandbox Socket Behavior:** Localhost TCP sockets (`127.0.0.1:27017` and local dev servers) hit `EACCES` inside the restricted terminal sandbox, so live MongoDB checks, `npm.cmd test`, and temporary E2E daemons were executed with `BypassSandbox: true`.
