# Activity 8: Phase 8 Security Hardening & Integration Review Evidence

- **Date:** 2026-12-11
- **Development Phase:** Phase 8 (Integration, Security Hardening, and Regression Testing)
- **Review Scope:**
  - `server/app.js`, `server/routes/authRoutes.js`
  - `server/middleware/rateLimitMiddleware.js`, `server/middleware/errorMiddleware.js`
  - `server/tests/security.test.js`, `server/tests/auth.login.test.js`, `server/tests/auth.register.test.js`
  - `client/src/pages/AdminUsersPage.jsx`, `client/src/pages/MyBookingsPage.jsx`, `client/src/pages/RegisterPage.jsx`
  - `client/src/utils/errorUtils.js`

---

## 1. Phase 8 Implemented Hardening (Steps 8.3–8.4)

1. **Authentication Rate Limiting ([rateLimitMiddleware.js](../../server/middleware/rateLimitMiddleware.js), [authRoutes.js](../../server/routes/authRoutes.js)):**
   - Added `express-rate-limit@^8.7.6` with separate `MemoryStore` limiters: **10 requests / IP / 15 min** on `POST /api/auth/login` and **5 requests / IP / 15 min** on `POST /api/auth/register`.
   - Enabled standard `RateLimit-*` headers, disabled legacy `X-RateLimit-*` headers, returned `{ success: false, message }` with HTTP `429`, left Express `trust proxy` disabled (`false`), and provided `createApp({ authRateLimit })` / `createAuthRouter(rateLimitOptions)` for deterministic isolated test verification while always enforcing `10`/`5` limits outside `NODE_ENV=test`.
2. **HTTP Security Headers & Body Limits ([server/app.js](../../server/app.js), [server/middleware/errorMiddleware.js](../../server/middleware/errorMiddleware.js)):**
   - Added `helmet@^9.0.0`, disabled `X-Powered-By`, preserved CORS (`origin: env.clientUrl`), set `express.json({ limit: '16kb' })`, and handled `entity.too.large` (`413`) with JSON `{ success: false, message: 'Request payload is too large' }`.
3. **Frontend Integration Fixes ([AdminUsersPage.jsx](../../client/src/pages/AdminUsersPage.jsx), [MyBookingsPage.jsx](../../client/src/pages/MyBookingsPage.jsx), [RegisterPage.jsx](../../client/src/pages/RegisterPage.jsx)):**
   - Added `{ preserveError = false }` table refreshes on failed review/cancel mutations in `AdminUsersPage.jsx` and `MyBookingsPage.jsx` (matching `AdminBookingsPage.jsx`).
   - Added matching `maxLength` attributes (`name: 100`, `institutionalId: 50`, `department: 100`, `clubName: 100`) and validation bounds in `RegisterPage.jsx`.

---

## 2. CodeZero Activity 8 Review & Independent Verification (Step 8.8)

CodeZero Activity 8 reported **0 Critical, 0 High, 2 Medium, and 6 Low** findings (`F1`–`F8`). Independent verification against the repository source code yielded **0 additional code changes**:

| ID | Severity | Area | CodeZero Finding / Claim | Disposition | Independent Verification Evidence |
| --- | --- | --- | --- | --- | --- |
| **F1** | Medium | `server/app.js:35` | Global `express.json({ limit: '16kb' })` might reject legitimate larger admin payloads. | **Deferred** *(Intentional)* | Across `User`, `Resource`, and `Booking`, max string fields (`<= 500` chars) keep every valid payload under `1.5 KB` (`>10×` under `16kb`). Protects all JSON endpoints cleanly. |
| **F2** | Medium | `server/middleware/rateLimitMiddleware.js:17-29` | Rate limiters use single-process `MemoryStore` (not shared across instances, resets on restart). | **Deferred** *(Known Limitation)* | Intentional for single-instance assessment (`Redis` out of scope); documented as a known operational limitation. |
| **F3** | Low | `server/app.js:29` | Claims `helmet()` omits Content Security Policy by default. | **Rejected** *(False Positive)* | Inspected `server/node_modules/helmet/index.mjs:314-318`: `helmet@9.0.0` enables `contentSecurityPolicy()` by default whenever `options.contentSecurityPolicy` is `undefined`. Disabling CSP would weaken security headers. |
| **F4** | Low | `server/routes/authRoutes.js:13-16` | Claims `env.nodeEnv === 'test'` ternary is redundant because tests override `authRateLimit`. | **Rejected** *(Would Break Tests)* | `auth.register.test.js` sends `14` `postRegister(` requests and `auth.login.test.js` sends `10` `postLogin(` requests against default `app` without overrides. Removing the ternary would cap registration at `5` requests and immediately fail `auth.register.test.js` with `429`. Meanwhile, `security.test.js` tests exact `10`/`5` limits via `createApp({ authRateLimit })` and a spawned `NODE_ENV=production` child process. |
| **F5** | Low | `client/src/utils/errorUtils.js:1-19` | Suggests optional explicit `429`/`413` branch in `extractErrorMessage`. | **Rejected** *(Unnecessary)* | `errorUtils.js:10-12` already surfaces `{ success: false, message }` directly for both `429` and `413` (verified live on `/login` and `/register`). |
| **F6–F8** | Low | `RegisterPage.jsx`, `AdminUsersPage.jsx`, `MyBookingsPage.jsx`, `security.test.js` | Positive observations confirming validation parity, `preserveError` refresh, and security test assertions. | **Verified** *(Positive Confirmations)* | Verified accurate against source and passing tests (`3` positive confirmations). |

Summary: **3 rejected (`F3`, `F4`, `F5`), 3 positive confirmations (`F6`–`F8`), 2 deferred (`F1`, `F2`), and 0 additional code changes.**

---

## 3. Verified Phase 8 Quality, Dependency & Smoke Results

### Backend Automated Suite & Dependency Audit (`server/`)
- **`npm.cmd test`** (`node --test --test-concurrency=1 tests/*.test.js` on `reservehub_test`):
  - **99/99 tests passed across 15 suites** (`99 passed, 0 failed, 0 cancelled, 0 skipped`, `duration_ms: 65466.71`), including `5` new tests in [security.test.js](../../server/tests/security.test.js).
- **`npm.cmd audit --omit=dev`:**
  - **`0` production dependency vulnerabilities** (`found 0 vulnerabilities`).
  - *(Note: full `npm.cmd audit` flags `2` moderate `minimatch` advisories solely inside devDependency `nodemon`; `npm audit fix --force` was intentionally not run.)*

### Frontend Quality (`client/`)
- **`npm.cmd run lint`** (`oxlint`): **`0` warnings and `0` errors** (`43` files, `104` rules).
- **`npm.cmd run build`** (`vite build`): **Successful** (`2339` modules transformed in `4.55s`).

### Focused Verification & Phase 8.6 Smoke E2E (`reservehub_phase8_smoke_verify`)
- **Phase 8.4 Browser Verification (`reservehub_test`):** Verified `RegisterPage` DOM `maxLength` attributes (`100`/`50`/`100`/`100`), live `429` error banners on submission `6` (`/register`) and attempt `11` (`/login`), and stale-row refresh with preserved `409` error alerts in `AdminUsersPage` and `MyBookingsPage`.
- **Phase 8.6 Browser Smoke Suite (`reservehub_phase8_smoke_verify`):** **8/8 smoke scenarios passed** (registration/approval, approved login, admin resource create/edit/toggle, resource browsing & 12-slot IST availability, user booking request, admin approval, user cancellation, and logout/protected route guards) with **`0` browser console or uncaught page errors**.
- **Development Database Integrity:** Stopped temporary verification servers, dropped `reservehub_phase8_smoke_verify` (`verifyDbStillExists: false`), and confirmed `reservehub` remained intact (`4` users, `16` resources, `1` booking).
