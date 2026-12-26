# Code0 Development Experience Log

This document records how I used the **CodeZero (`Code0`) VS Code extension** during the development of **ReserveHub**, alongside independent verification, code edits, automated test execution (`node:test`), static linting (`oxlint`), and live E2E validation performed with **Antigravity**.

Throughout the project, Code0 served strictly as a read-only external reviewer and architecture advisor. Every Code0 finding or suggestion was inspected line-by-line against the actual repository source code before I accepted, rejected, or deferred any change.

---

## Complete Activity Index (`Activity 1`–`Activity 12`)

| Activity | Phase & Focus | Supporting Report | Primary Outcome |
| --- | --- | --- | --- |
| **Activity 1** | Phase 2 Backend & DB Foundation | [evidence/activity-01-review.md](evidence/activity-01-review.md) | Accepted `H3`, `M7`, `M8` (`env.js` & `db.js` error propagation); rejected `Booking.js` `endTime` rewrite |
| **Activity 2** | Phase 1–2 Schema Revision Verification | [activity-02-review.md](activity-02-review.md) | Accepted `M4` (`Resource.js` dynamic category error); rejected stale `C1`, `H3`, `H4`, `M10` (`38/38` tests) |
| **Activity 3** *(Selected)* | Phase 3 Authentication & Authorization | [evidence/activity-03-review.md](evidence/activity-03-review.md) | Conditional pass; implemented `3` `authMiddleware.js` guards + supplementary audit (`69/69` tests) |
| **Activity 4** | Phase 4 Admin User Approval APIs | [evidence/activity-04-review.md](evidence/activity-04-review.md) | Broad pass hit ~50k-token loop (`6m 15s`); focused pass verified `F1`–`F3` as implemented/false positives (`77/77` tests) |
| **Activity 5** | Phase 5 Resource Management | [reviews/activity-05-review.md](reviews/activity-05-review.md) | `0` Critical/High/Medium, `2` Low (`L1` retained by design, `L2` deferred); `85/85` tests |
| **Activity 6** *(Selected)* | Phase 6 Booking & Slot Availability | [reviews/activity-06-review.md](reviews/activity-06-review.md) | Fixed `F5` & `F6` (pending unique index & startup `init()`); disproved `7` false positives (`94/94` tests, `16/16` E2E) |
| **Activity 7** *(Selected)* | Phase 7 Frontend & Integration | [reviews/activity-07-review.md](reviews/activity-07-review.md) | Accepted `F1` & `F2`, rejected `F3` & `F5`, deferred `F4` (`46/46` browser E2E, `94/94` tests) |
| **Activity 8** *(Selected)* | Phase 8 Security Hardening | [reviews/activity-08-review.md](reviews/activity-08-review.md) | Rejected `F3`–`F5`, confirmed `F6`–`F8`, deferred `F1`–`F2`; `0` extra edits (`99/99` tests, `8/8` smoke E2E) |
| **Activity 9** | Phase 9 Analytics, Calendar & Suggestions | [reviews/activity-09-review.md](reviews/activity-09-review.md) | Intermediate pass: `0/9` confirmed bugs (rejected CSV `window.location.href`); final pass inconclusive -> Phase 9.7 (`113/113` tests) |
| **Activity 10** *(Selected)* | Enhancement Phase 1.3 Password Recovery Security Hardening | [reviews/activity-10-review.md](reviews/activity-10-review.md) | Hardened SMTP enumeration parity, concurrent rollback isolation, atomic `tokenVersion` JWT revocation, and browser token hygiene (`123/123` tests, live Mailpit & E2E) |
| **Activity 11** | Enhancement Phase 2 Admin Booking CSV Export Review | [reviews/activity-11-review.md](reviews/activity-11-review.md) | Hardened formula-injection regex against leading whitespace/control chars, deferred `revokeObjectURL`, fixed CORS `Content-Disposition` exposure during browser E2E (`129/129` tests) |
| **Activity 12** | Enhancement Phase 3 In-App Notification System Review | [reviews/activity-12-review.md](reviews/activity-12-review.md) | Code0 hit a repetitive loop after `10m 41s` and stopped incomplete; independent audit hardened polling/mark-read race guards, `404` checks, live unread counts, `MAX_PAGE = 10000`, and `DashboardLayout.css` desktop selector specificity (`135/135` tests, `12/12` browser E2E) |

---

## Five Selected Assessment Activities (Detailed Showcase)

These five activities represent the strongest evidence of how I worked with Code0 across backend security, concurrency control, frontend UX hardening, rate-limit architecture, and critical evaluation of inaccurate AI suggestions.

### 1. Activity 3 — Phase 3 Authentication & Authorization Review
- **Development Task / Problem:** After implementing public `faculty`/`club_head` registration, login, `GET /api/auth/me`, `protect`, `authorizeRoles`, and `seedAdmin.js` (and checking `10` Postman scenarios), I needed to validate the auth pipeline for missing edge cases, token verification weaknesses, and RBAC bypass risks.
- **How Code0 Assisted:** I ran a Code0 review on the Phase 3 authentication changes. Code0 issued a **conditional pass** with no Critical or High findings.
- **Code0 Findings & Limitations:**
  1. Flagged that `authorizeRoles` checked `req.user` and `req.user.role` without independently re-checking `req.user.approvalStatus === 'approved'`.
  2. Flagged that `jwt.verify()` accepted tokens signed without an `exp` claim unless `exp` presence was explicitly verified.
  3. Flagged that Bearer header parsing (`parts[0] !== 'Bearer'`) was case-sensitive rather than case-insensitive.
  4. *Limitation:* Code0 produced repetitive commentary and left core files (`authService.js`, `authValidator.js`, `User.js`, `env.js`, `app.js`, `seedAdmin.js`, and auth test suites) uninspected.
- **Independent Verification Performed:** With Antigravity, I audited every file Code0 skipped (`bcryptjs` `10`-round hashing, dummy-hash login comparison, `HS256` JWT signing, `restrictions` against public admin signup, `72`-byte UTF-8 password checks, and `reservehub_test` isolation), implemented all three middleware checks in `server/middleware/authMiddleware.js`, added `2` focused regression tests in `server/tests/auth.middleware.test.js`, and ran `npm.cmd test`.
- **Final Outcome:**
  - **Accepted & Implemented:** All `3` defense-in-depth middleware improvements (`authMiddleware.js`).
  - **Deferred:** Brute-force rate limiting and password-change token revocation (`passwordChangedAt`), deferred to Phase 8 / production hardening.
  - **Test Baseline:** `69/69` backend tests passed across `11` suites ([evidence/activity-03-review.md](evidence/activity-03-review.md)).

### 2. Activity 6 — Phase 6 Booking Concurrency & Index Initialization Review
- **Development Task / Problem:** Implementing fixed `Asia/Kolkata` (`08:00–20:00`) booking slots, single-level admin approvals, owner cancellation, and race-condition prevention against double-bookings without relying on replica-set transactions.
- **How Code0 Assisted:** Code0 reviewed `Booking.js`, `slotTime.js`, `bookingValidator.js`, `bookingService.js`, `bookingController.js`, `bookingRoutes.js`, `resourceRoutes.js`, `app.js`, `server.js`, `errorMiddleware.js`, and tests, returning **`11` findings (`F1`–`F10`)**.
- **Code0 Findings:** Raised critical/high claims (`F1`–`F4`, `F7`, `F8a`, `F10`) alleging missing role guards, missing approved partial unique indexes, missing operating-hour validation, missing inactive-resource handling, and missing ownership checks, plus two concurrency/startup points (`F5` missing DB guard for concurrent same-user duplicate `pending` requests; `F6` Mongoose index builds starting asynchronously after `app.listen`).
- **Independent Verification Performed:** With Antigravity, I traced every line of the controller–validator–service–model call chain (`bookingRoutes.js`, `Booking.js`, `bookingService.js`, `slotTime.js`) and inspected existing `bookings.test.js` and `db.integration.test.js` suites. I ran `Promise.all` race tests, verified MongoDB indexes in `reservehub_e2e_verify.bookings`, executed `16` live HTTP scenarios via `fetch`, and ran `npm.cmd test`.
- **Final Outcome:**
  - **Rejected (`7` False Positives — `F1`, `F2`, `F3`, `F4`, `F7`, `F8a`, `F10`):** Verified every control was already implemented and tested.
  - **Retained by Design (`2` — `F8b`, `F9`):** Preserved free-text trimmed `purpose` (`1–500` chars) and resource deactivation preserving historical/existing bookings while blocking `approveBooking` when inactive (`409`).
  - **Accepted & Fixed (`2` Real Defects — `F5`, `F6`):** Added `{ userId: 1, resourceId: 1, startTime: 1 }` partial unique pending index (`Booking.js` + `11000` -> `409` handling in `bookingService.js`) and explicit `await Promise.all([User.init(), Resource.init(), Booking.init()])` before `app.listen` (`server.js`).
  - **Verified Result:** `94/94` backend tests (`14` suites) and `16/16` live HTTP E2E checks passed cleanly ([reviews/activity-06-review.md](reviews/activity-06-review.md)).

### 3. Activity 7 — Phase 7 Frontend Development & Integration Review
- **Development Task / Problem:** Reviewing the complete React `19` + Vite SPA (`client/`) across authentication context, Axios interceptors, role-protected routes, booking pages, and admin management tables before moving to security hardening.
- **How Code0 Assisted:** Code0 reviewed the Phase 7 frontend tree and reported **`5` findings (`0` Critical, `0` High, `1` Medium `F1`, `4` Low `F2`–`F5`)**.
- **Code0 Findings:**
  - `F1` (Medium): `ResourceCard.jsx` rendered a clickable `Book Now` link even when `resource.isActive === false`.
  - `F2` (Low): `AdminBookingsPage.jsx` silently ignored failures when loading resource filter options (`.catch(() => {})`).
  - `F3` (Low): New resource modal initialized capacity to `'10'` and `isActive: true`.
  - `F4` (Low trade-off): JWT stored in `localStorage` instead of `HttpOnly` cookies.
  - `F5` (Low): `MyBookingsPage.jsx` did not duplicate a frontend `booking.userId === currentUser.id` check before showing Cancel.
- **Independent Verification Performed:** I checked the exact JSX/service lines with Antigravity, tested inactive fixture cards and simulated `500` resource-filter failures with **Retry** recovery in a live browser against an isolated proxy (`reservehub_test`), ran `oxlint` and `vite build`, ran `94` backend tests, and completed `46/46` desktop (`1280x800`) and mobile (`390x844`) browser E2E scenarios (`44` live backend + `2` controlled fixtures on `reservehub_phase7_e2e_verify`).
- **Final Outcome:**
  - **Accepted & Fixed (`F1`, `F2`):** Rendered a disabled `Unavailable` button for inactive `ResourceCard`s and surfaced an isolated non-blocking warning `AlertBanner` with a `Retry` button in `AdminBookingsPage.jsx` while keeping `409` booking error alerts intact.
  - **Rejected (`F3`, `F5`):** Kept editable validated modal defaults (`F3`) and skipped redundant frontend ownership filters since `/api/bookings/my` and `PATCH /cancel` enforce ownership server-side (`F5`).
  - **Deferred (`F4`):** Kept `localStorage` (`reservehub_token`) as an explicit SPA assessment trade-off ([reviews/activity-07-review.md](reviews/activity-07-review.md)).

### 4. Activity 8 — Phase 8 Security Hardening Review
- **Development Task / Problem:** After implementing authentication rate limiting (`express-rate-limit`), HTTP security headers (`helmet`), `16kb` JSON payload bounds (`413`), stale-state list refreshes (`preserveError`), and registration `maxLength` parity, I requested a security review of the hardening changes.
- **How Code0 Assisted:** Code0 reported **`0` Critical, `0` High, `2` Medium (`F1`, `F2`), and `6` Low (`F3`–`F8`)** findings across server security middleware and frontend validation updates.
- **Code0 Findings:**
  - `F1` (Medium): `16kb` JSON body limit applied globally rather than only to auth routes.
  - `F2` (Medium): In-memory `MemoryStore` resets on restart and is single-process only.
  - `F3` (Low): Claimed `helmet()` omitted Content Security Policy by default.
  - `F4` (Low): Claimed `env.nodeEnv === 'test'` rate-limit headroom (`1000`) in `authRoutes.js` was redundant.
  - `F5` (Low): Suggested extra `429`/`413` special-casing inside `extractErrorMessage`.
  - `F6`–`F8` (Low): Confirmed frontend `maxLength` parity, `preserveError` error-state handling, and security test coverage.
- **Independent Verification Performed:** With Antigravity, I inspected `server/node_modules/helmet/index.mjs` (lines `314–318`), `authRoutes.js`, `auth.register.test.js` (`14` unmocked registration requests), and `errorUtils.js`. I re-ran `npm.cmd test` (`99/99` across `15` suites), `npm.cmd audit --omit=dev` (`0` vulnerabilities), `oxlint`, `vite build`, and `8/8` live browser smoke E2E checks (`reservehub_phase8_smoke_verify`).
- **Final Outcome:**
  - **Confirmed (`3` — `F6`–`F8`) & Zero Code Changes Required (`0` active bugs).**
  - **Rejected (`3` — `F3`, `F4`, `F5`):** `helmet@9.0.0` already enables default CSP unless explicitly disabled (`F3`), removing test headroom would immediately break `auth.register.test.js` with HTTP `429` (`F4`), and `errorUtils.js` already surfaces `429`/`413` messages (`F5`).
  - **Deferred (`2` — `F1`, `F2`):** Kept `16kb` payload guard (`>10×` larger than valid `<= 500`-char payloads) and documented `MemoryStore` as a known single-instance limitation.
  - *(Note: Subsequent manual UI polish — `1–8`h multi-slot selection, modal cleanup, simplified user dashboard, and `slotStarts` legacy backfill — was implemented and verified directly afterward without Code0 review; see Section `4` of [reviews/activity-08-review.md](reviews/activity-08-review.md).)*

### 5. Activity 10 — Enhancement Phase 1.3 Password Recovery Security Hardening
- **Development Task / Problem:** After adding self-service password recovery (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, Nodemailer SMTP integration, `ForgotPasswordPage`, and `ResetPasswordPage`), I needed to verify whether registered accounts could be enumerated during SMTP failures, whether concurrent resets or failed mail deliveries interfered with active tokens, whether prior JWTs survived password resets, and whether reset tokens could leak via logs, referrers, or URL bars.
- **How Code0 Assisted & Documentation Scope:** Code0 reviewed the initial password recovery changes and flagged findings `F-A1`–`F-A8`. Because verbatim text descriptions for each `F-A1`–`F-A8` ID were not included in the review verification prompt, my verification audit recorded findings honestly against the five explicit security criteria rather than reconstructing unverified claims ([reviews/activity-10-review.md](reviews/activity-10-review.md)).
- **Independent Verification & Security Fixes Implemented:**
  1. **Account Enumeration (`authService.js`):** Stopped propagating `503` publicly on SMTP failure (`requestPasswordReset` now catches errors, logs `sanitizeDeliveryError(error)` internally, and returns the exact generic `200` message as unknown emails), alongside dummy SHA-256 token hashing and a `200ms` non-test response floor.
  2. **Concurrent Recovery Isolation (`authService.js`):** Preserved atomic `findOneAndUpdate` single-use consumption in `resetPasswordWithToken` and scoped failed-SMTP cleanup to `{ _id: user._id, resetPasswordTokenHash }` so a failing earlier SMTP attempt never deletes a newer token.
  3. **Post-Reset JWT Invalidation (`User.js`, `authService.js`, `authMiddleware.js`):** Added per-user `tokenVersion` (`default: 0`), embedded it in `HS256` JWTs, incremented it atomically (`$inc: { tokenVersion: 1 }`) on password reset, and enforced version matching in `protect` while remaining compatible with existing legacy user documents at version `0`.
  4. **Token Exposure Hygiene (`authService.js`, `client/index.html`, `ResetPasswordPage.jsx`):** Redacted URLs, 64-hex tokens, MongoDB URIs, and `env.smtp.pass` in error logs, added `<meta name="referrer" content="no-referrer" />` alongside `helmet()`, and scrubbed `?token=` from browser URLs immediately on page capture (`setSearchParams(..., { replace: true })`).
  5. **SMTP Configuration (`env.js`, `emailService.js`):** Verified environment-only SMTP credentials and test-only `jsonTransport` restrictions.
- **Final Outcome:**
  - **Verified & Hardened:** Passed `123/123` automated backend tests (`19` suites on `reservehub_test`), `oxlint` (`0` warnings/errors across `46` files), `vite build` (`2342` modules), `0` production dependency vulnerabilities, live Windows **Mailpit** SMTP delivery/rollback verification (`reservehub_mailpit_verify`), and `10/10` headless Chrome E2E scenarios (`reservehub_phase1_5_verify`) ([reviews/activity-10-review.md](reviews/activity-10-review.md)). *(Separately after the Code0 review and Enhancement Phases 2–3, live external **Gmail SMTP** `smtp.gmail.com:465` email delivery and full password recovery were also verified against `reservehub_gmail_verify`; see Section `5` of [reviews/activity-10-review.md](reviews/activity-10-review.md).)*

---

## Earlier & Additional Recorded Activities (`Activities 1, 4, 9, 11 & 12` Preserved)

### Activity 1: Backend Architecture Analysis and Code Review (`2026-12-09`)
- **Phase:** Phase 2 (Backend & Database Foundation) — [evidence/activity-01-review.md](evidence/activity-01-review.md)
- **Summary:** I asked Code0 for a read-only review of `10` core backend files (`server.js`, `app.js`, `env.js`, `db.js`, models, error middleware, `seed.js`). Code0 flagged `3` high, `9` medium, and `5` low findings. With Antigravity testing, I accepted `H3`, `M7`, and `M8` (explicit `CLIENT_URL` validation in production and `connectDB()` error propagation so callers run `finally` cleanup), rejected Code0's suggested `Booking.js` `endTime` rewrite because Mongoose casting (`CastError`) and required checks already rejected invalid dates, and kept integer capacity validation.

### Activity 4: Phase 4 Admin User Approval Management Review (`2026-12-10`)
- **Phase:** Phase 4 (Admin User Approval Management) — [evidence/activity-04-review.md](evidence/activity-04-review.md)
- **Summary:** My initial broad Code0 prompt entered a repetitive loop and halted incomplete after ~50,000 tokens (`6` minutes `15` seconds). Re-running with a shorter focused prompt confirmed zero Critical issues and raised `F1`–`F3`, all of which Antigravity inspection verified as already fixed in Phase 3 (`authMiddleware.js`) or false positives (`findOneAndUpdate` conflict branches in `adminUserService.js`). All `77/77` automated tests (`12` suites), `8` Postman tests, and MongoDB Compass checks passed with `0` code changes.

### Activity 9: Phase 9 Analytics, Weekly Calendar & Inconclusive Final Pass (`2026-12-14`)
- **Phase:** Phase 9 (Admin Analytics, Weekly Availability & Alternative Suggestions) — [reviews/activity-09-review.md](reviews/activity-09-review.md)
- **Summary:** Code0's intermediate pass flagged `9` findings against Phase 9.2–9.4 (`0` real bugs: `2` intentional design observations, `5` factual inaccuracies claiming IST week helpers/hooks/tests were missing, `2` outdated baseline references, and `Finding 9` suggesting `window.location.href` CSV downloads that would fail with `401` by omitting Bearer headers). A subsequent final Code0 pass stalled with prolonged latency and repetitive loops and was closed incomplete; I verified the frozen release independently (`MAX_BOOKING_HOURS = 8`, `113/113` tests, and browser E2E checks).

### Activity 11: Enhancement Phase 2 Admin Booking CSV Export Review (`2026-12-26`)
- **Phase:** Enhancement Phase 2 (Admin Booking CSV Export) — [reviews/activity-11-review.md](reviews/activity-11-review.md)
- **Summary:** After implementing `GET /api/admin/bookings/export` and the authenticated Axios Blob download UI on `/admin/bookings`, review verified admin RBAC, filter parity, non-PII field selection, and route precedence while surfacing three Low hardening items: broadening `FORMULA_INJECTION_REGEX` in `server/utils/csvExport.js` to catch formulas preceded by newlines, control characters, and Unicode spaces; deferring `URL.revokeObjectURL` cleanup in `AdminBookingsPage.jsx`; and expanding `admin.bookingsExport.test.js` (`6` tests covering IST midnight rollover, single-bound/userId filters, and orphaned references), while deferring cursor streaming, extra export indexes, and UTF-8 BOM. Subsequent live Chrome E2E verification (`9/9` checks) also caught and fixed missing CORS `exposedHeaders: ['Content-Disposition']` in `server/app.js`, passing `129/129` backend tests across `20` suites.

### Activity 12: Enhancement Phase 3 In-App Notification System Review (`2026-12-26`)
- **Phase:** Enhancement Phase 3 (Role-Based In-App Notifications & Unread Tracking) — [reviews/activity-12-review.md](reviews/activity-12-review.md)
- **Code0 Attempt vs. Independent Audit:** During Phase 3.3, a Code0 review pass entered an extended repetitive generation loop and was stopped incomplete after `10` minutes and `41` seconds without producing a usable report. Rather than fabricating Code0 findings, I recorded the inconclusive attempt transparently and conducted a full independent source audit, targeted hardening pass, and browser E2E verification with Antigravity.
- **Independent Fixes & Verification Outcome:** Added monotonic `listSeqRef`/`unreadSeqRef` sequence guards and overlap locks in `client/src/components/layout/NotificationBell.jsx` so stale 30-second polls cannot overwrite mark-read state; added a concurrent-deletion `404` guard in `markNotificationAsRead` and replaced hardcoded `unreadCount: 0` with live `countDocuments` in `markAllNotificationsAsRead` (`server/services/notificationService.js`); capped `?page=` at `MAX_PAGE = 10000` (`400`) in `server/validators/notificationValidator.js`; expanded `server/tests/notifications.test.js` (`135/135` automated backend tests across `21` suites); and fixed a `.brand-link.dashboard-mobile-brand` CSS specificity issue in `client/src/layouts/DashboardLayout.css` uncovered while inspecting `17-admin-notifications.png` and `18-user-notifications.png` during `12/12` live Chrome E2E checks (`oxlint`: `0` issues across `48` files; `vite build`: `1.35s`).

*(Note: [Activity 2](activity-02-review.md) verified schema revisions and fixed the derived `RESOURCE_CATEGORIES` message `M4`; [Activity 5](reviews/activity-05-review.md) audited resource management with `0` Critical/High/Medium findings and `85/85` passing tests.)*

---

## Observed Limitations of Code0 Across the Project

1. **Repetitive Loops & Prolonged Latency:** In Activity 3 (partial repetition), Activity 4 (~50,000-token incomplete run), the final Activity 9 pass (inconclusive after prolonged latency), and Activity 12 (`10m 41s` repetitive loop stopped incomplete), broad multi-file prompts caused Code0 to loop or stall without finishing.
2. **Stale Snapshots & Missed Untracked Working-Tree Files:** In Activities 2, 4, 8, and 9, Code0 reported outdated line references (`94/14` tests, missing utilities/tests) rather than reading uncommitted/untracked files accurately.
3. **False Positives & Incompatible Recommendations:** Activity 6 (`7/11` false positives), Activity 8 (`F3` CSP misreading `helmet@9.0.0`, `F4` test rate-limit claim), and Activity 9 (`Finding 9` `window.location.href` download incompatible with Bearer JWT auth) reinforced why every AI review suggestion must be verified directly against the codebase and tests before modifying code.
