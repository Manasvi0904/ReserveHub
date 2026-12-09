# Activity 2: CodeZero Review Verification & Resource Validation Fix

- **Date:** 2026-12-09
- **Development Phase:** Phase 1 & Phase 2 Revision (Step R.5.2)
- **Git Baseline Reviewed:** Branch `main` at commit `c153a82` plus uncommitted Steps R.2–R.4 working tree changes
- **Verification Mode:** Code inspection and read-only runtime/unit/integration verification against the current working tree (without mutating `reservehub` development data)

---

## 1. Summary of Verified Findings

| Finding | Subject | Classification | Outcome |
| --- | --- | --- | --- |
| **C1** | `Booking.js` `endTime` short-circuit validator | **False positive** | Rejected; Mongoose `Date` casting (`CastError`) and `required` validation (`ValidatorError`) reject all invalid/missing dates independently, and custom validation rejects equal/reversed times. |
| **H3** | `env.js` allegedly defaulting `CLIENT_URL` to `localhost` in production | **Outdated / False positive** | Rejected; already fixed before `c153a82`. `NODE_ENV=production` requires explicit `CLIENT_URL` and rejects wildcards, paths, queries, and credentials. |
| **H4** | `db.js` allegedly calling `process.exit(1)` and bypassing seed cleanup | **Outdated / False positive** | Rejected; already fixed before `c153a82`. `connectDB()` sanitizes, logs, and rethrows errors so `server.js` and `seed.js` execute their own error/cleanup blocks. |
| **M3** | `Resource.js` missing unique compound index on `(name, category)` | **Deferred design trade-off** | Deferred; `reservehub.resources` currently has `11` documents and `0` `(name, category)` duplicates, and enforcing uniqueness would block identically named equipment items unless explicitly desired in Phase 5. |
| **M4** | `Resource.js` hardcoded category validation error message | **Valid (low-severity maintainability)** | **Accepted & Fixed** in `server/models/Resource.js` by deriving the message dynamically from `RESOURCE_CATEGORIES.join(', ')`. |
| **M10** | Development defaults for `NODE_ENV`, `PORT`, and `CLIENT_URL` | **False positive (intentional defaults)** | Retained; `MONGO_URI` has no default, `CLIENT_URL` defaults to `localhost` only when `NODE_ENV !== 'production'`, and `PORT`/`NODE_ENV` defaults are intentional for local development. |

> **Note on Review Currency:** `H3` and `H4` reflect older pre-hardening observations documented in [docs/evidence/activity-01-review.md](evidence/activity-01-review.md) rather than `HEAD` (`c153a82`) or the current working tree, whereas `M4` referenced the 9-category enum message introduced in Step R.3.

---

## 2. Verification Evidence

### Baseline & Suite State (`npm.cmd test` in `server/`)
- **Total Tests:** `38` across `5` suites (`38` passed, `0` failed, `0` skipped)
  - `tests/api.test.js`: `7` passed
  - `tests/booking.model.test.js`: `11` passed
  - `tests/db.integration.test.js`: `4` passed (against isolated `reservehub_test` DB)
  - `tests/resource.model.test.js`: `6` passed
  - `tests/user.model.test.js`: `10` passed
- **`server/scripts/seed.js` Sample Resources:** `15` defined (`14` active, `1` inactive `Maintenance Room`).

### Targeted Verification Results
- **C1 (`Booking` Date Validation):** In-memory `doc.validate()` checks rejected `'not-a-date'` and `new Date('invalid')` (`CastError`), `null` and `''` (`ValidatorError` required), and equal or reversed `startTime`/`endTime` (`ValidatorError: End time must be strictly after start time`).
- **H3 & M10 (`env.js` Configuration Validation):**
  - `NODE_ENV=production` with empty `CLIENT_URL` -> exited `1` (`CLIENT_URL is required when NODE_ENV is production.`).
  - `CLIENT_URL=*` -> exited `1` (`CLIENT_URL must be an explicit HTTP or HTTPS origin and cannot contain wildcards.`).
  - `NODE_ENV=production` with `CLIENT_URL=https://reservehub.college.edu` -> exited `0`.
  - Empty `NODE_ENV`, `PORT`, `CLIENT_URL` with valid `MONGO_URI` -> exited `0` with `development`, `5000`, `http://localhost:5173`.
- **H4 (`db.js` Error Propagation):** Calling `connectDB()` with unreachable `127.0.0.1:27999` propagated `connect ECONNREFUSED 127.0.0.1:27999` to the caller without calling `process.exit(1)`.
- **M3 (`Resource` Uniqueness Check):** Read-only check of `reservehub.resources` confirmed `11` documents and `0` duplicate `(name, category)` pairs.

---

## 3. Accepted Fix Applied (Step R.5.2)

- **File Modified:** `server/models/Resource.js`
- **Change:** Replaced the hardcoded 9-category error string with:
  ```js
  message: `Category must be one of: ${RESOURCE_CATEGORIES.join(', ')}`,
  ```
- **Deferred Items:**
  - Password hashing (`User`), authentication/RBAC, account approval, resource CRUD, and booking request/approval/conflict logic remain deferred to Phases 3–6.
  - `(name, category)` uniqueness index evaluation (`M3`) remains deferred to Phase 5.
