# Activity 5: Phase 5 Resource Management Review Evidence

- **Date:** 2026-12-10
- **Development Phase:** Phase 5 (Resource Management)
- **Files Reviewed:**
  - `server/models/Resource.js` (`RESOURCE_CATEGORIES` named export)
  - `server/validators/resourceValidator.js`
  - `server/services/resourceService.js`
  - `server/controllers/resourceController.js`
  - `server/routes/resourceRoutes.js`
  - `server/app.js` (`/api/resources` mounting)
  - `server/tests/resources.test.js`

---

## 1. CodeZero Review Summary

- **Severity Breakdown:**
  - **Critical:** `0`
  - **High:** `0`
  - **Medium:** `0`
  - **Low:** `2`
- **Source Code Fixes Required:** None (`0` source edits needed).

---

## 2. Findings & Resolution Decisions

| Finding | Severity | Description | Resolution Decision |
| --- | --- | --- | --- |
| **L1** | Low | Duplicate resource names are allowed (`Resource.js` has no unique constraint on `name`). | **Retained by design:** Approved Phase 5 requirements intentionally allow duplicate resource names across rooms/equipment. The existing `Resource` schema and `{ category: 1, isActive: 1 }` index were retained unchanged. |
| **L2** | Low | Optional cosmetic improvement noted for `AppError` status calculation (`String(statusCode).startsWith('4') ? 'fail' : 'error'`). | **Deferred:** Existing `AppError` status calculation is functionally correct. Deferred to avoid unrelated changes outside Phase 5 scope. |

---

## 3. Verified Implementation Controls

Verified against the implemented source files and automated integration tests:

1. **Route Mounting ([server/app.js](../../server/app.js)):** `/api/resources` mounts all five endpoints (`GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `PATCH /:id/status`) before `notFound` and `errorHandler`.
2. **RBAC & Admin Protection ([server/routes/resourceRoutes.js](../../server/routes/resourceRoutes.js)):** `protect` applies to all resource routes; read routes allow `'admin'`, `'faculty'`, and `'club_head'` (approved only); write routes (`POST`, `PATCH /:id`, `PATCH /:id/status`) are restricted to `'admin'` (`403` for non-admins, `401` for unauthenticated requests).
3. **Database-Level Active Visibility ([server/services/resourceService.js](../../server/services/resourceService.js)):**
   - Non-admin `listResources` forces `isActive: true` in the MongoDB filter; non-admin `getResourceById` queries `{ _id: resourceId, isActive: true }` and returns `404` for inactive resources.
   - Non-admin requests supplying `?isActive=true` or `?isActive=false` are rejected with `403`.
4. **Idempotent Status Updates:** `PATCH /api/resources/:id/status` uses atomic `findByIdAndUpdate` with `runValidators: true` and returns `200` for redundant activation or deactivation requests.
5. **Strict Input Validation ([server/validators/resourceValidator.js](../../server/validators/resourceValidator.js)):** Enforces ObjectId format (`400`), allowlisted query/body keys (`400`), duplicate/array/object-shaped query rejection (`400`), integer `capacity >= 1`, `RESOURCE_CATEGORIES` membership, and strict JSON boolean checks for `isActive`.
6. **Test Database Isolation ([server/tests/resources.test.js](../../server/tests/resources.test.js)):** Verifies `mongoose.connection.name === 'reservehub_test'`, drops `reservehub_test` in `before()` and `after()`, and closes the HTTP server and MongoDB connection on exit.

---

## 4. Final Automated & Manual Verification & Limitations

- **Backend Automated Test Suite (`npm.cmd test` in `server/`):**
  - **Suites:** `13` (`13` passed)
  - **Total Tests:** `85` (`85` passed, `0` failed, `0` skipped, exit code `0`, `57351.5186ms`)
  - Preserved all `77` tests from Phases 1–4 plus `8` new Phase 5 tests in `server/tests/resources.test.js`.
- **Frontend Verification (`client/`):**
  - `npm.cmd run lint` (`oxlint`): `0 warnings and 0 errors` (`4 files`, `97ms`).
  - `npm.cmd run build` (`vite build`): succeeded (`dist/index.html 0.43 kB`, `dist/assets/index-Bjiou4OV.css 1.84 kB`, `dist/assets/index-Cpmv5aD1.js 261.56 kB`, built in `3.57s`).
- **Manual Postman & MongoDB Compass Verification:**
  - **8 manual Postman test groups** passed across authentication, listing/category/status filtering, detail access, creation, updates, activation/deactivation, and unauthorized/validation rejection.
  - **MongoDB Compass verification completed:** Local `reservehub.resources` contains **16 resources** (`15` active and `1` inactive); `Placement Training Room` was successfully created, updated, deactivated, and reactivated; `Maintenance Room` remains inactive; unauthorized resource creation was rejected (`403`); and the existing `{ category: 1, isActive: 1 }` compound index is preserved.
- **Scope & Operational Limitations:**
  - On this Windows environment, sandboxed execution blocks local `127.0.0.1` sockets (`connect EACCES 127.0.0.1:27017` / ephemeral ports), so the backend test suite runs with sandbox bypass against local MongoDB.
  - Resource slot availability, booking conflict handling, permanent deletion, and frontend resource management views remain out of scope for Phase 5.
