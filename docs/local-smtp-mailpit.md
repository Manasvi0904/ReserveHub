# Local Password Recovery SMTP Testing with Mailpit (Windows)

This guide explains how to reproduce ReserveHub's local password recovery SMTP setup on Windows using **Mailpit**, without requiring Docker or external Mailtrap credentials.

---

## 1. Install Mailpit Outside the Repository

Install Mailpit globally on Windows using `winget` so no executable binaries are placed inside the ReserveHub repository:

```powershell
winget install --id axllent.mailpit --exact --accept-package-agreements --accept-source-agreements
```

Open a new terminal (so the updated `PATH` takes effect) and verify installation:

```powershell
mailpit version
```

*(If `mailpit` is not yet resolved in an existing shell, invoke `"$env:LOCALAPPDATA\Microsoft\WinGet\Packages\axllent.mailpit_Microsoft.Winget.Source_8wekyb3d8bbwe\mailpit.exe"` or open a fresh PowerShell/CMD window.)*

---

## 2. Configure `server/.env` for Local Mailpit SMTP

Preserve all existing variables in `server/.env` (`PORT`, `MONGO_URI`, `CLIENT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, and any local admin provisioning settings), and add or update only these non-secret SMTP settings:

```env
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_SECURE=false
SMTP_FROM=ReserveHub <no-reply@reservehub.local>
```

- Omit `SMTP_USER` and `SMTP_PASS` so Nodemailer delivers unauthenticated plaintext SMTP directly to local Mailpit (`server/services/emailService.js`).
- Ensure `server/.env` stays excluded from Git (`.gitignore` ignores `.env`).

---

## 3. Start Mailpit

Start Mailpit in its own terminal binding only to loopback (`127.0.0.1`):

```powershell
mailpit --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025
```

- **Local SMTP server:** `127.0.0.1:1025`
- **Mailpit Web Inbox & REST API:** `http://127.0.0.1:8025`

---

## 4. Reproduce the Isolated Password Recovery Workflow

Run against an isolated MongoDB database (such as `reservehub_mailpit_demo`) rather than the `reservehub` development database:

1. Ensure MongoDB is running on `127.0.0.1:27017` and Mailpit is running on `127.0.0.1:1025` / `:8025`.
2. In a dedicated PowerShell terminal inside `server/`, temporarily point `MONGO_URI` at the isolated database and start the backend:
   ```powershell
   $env:MONGO_URI = "mongodb://127.0.0.1:27017/reservehub_mailpit_demo"
   npm.cmd run dev
   ```
3. In a second terminal inside `client/`, start the frontend:
   ```powershell
   npm.cmd run dev
   ```
4. Register and approve a sample user in `reservehub_mailpit_demo` (or seed an approved faculty/club-head test account in that isolated database) and log in to confirm authentication.
5. Open `http://localhost:5173/forgot-password` (or submit `POST /api/auth/forgot-password`) with the test user's email address.
6. Open the Mailpit Web UI at `http://127.0.0.1:8025` to inspect the captured message:
   - Verify the subject (`Reset your ReserveHub password`), recipient, 15-minute expiry notice, and clickable reset link (`http://localhost:5173/reset-password?token=...`).
7. Follow the reset link, set a new password (`8` characters to `72` UTF-8 bytes), and confirm:
   - Logging in with the old password returns HTTP `401`.
   - Logging in with the new password returns HTTP `200`.
   - Re-submitting the already-used reset token returns HTTP `400`.
   - Previously issued JWTs return HTTP `401` on protected endpoints (`GET /api/auth/me`) due to `tokenVersion` increment.
   - Submitting an unknown email to `POST /api/auth/forgot-password` returns the identical generic `200` JSON response and delivers zero emails.
8. Remove the temporary isolated database when finished:
   ```powershell
   mongosh reservehub_mailpit_demo --eval "db.dropDatabase()"
   ```

---

## 5. Phase 1.4 Observed Verification Results

Verified locally using `axllent.mailpit` `v1.35.1` (`windows/amd64`), `ReserveHub` backend (`NODE_ENV=development` against `mongodb://127.0.0.1:27017/reservehub_mailpit_verify`), and live Mailpit endpoints (`127.0.0.1:1025` / `http://127.0.0.1:8025`):

- **Reset Email Delivery & Content:** `POST /api/auth/forgot-password` returned HTTP `200` and delivered 1 message to Mailpit (`Subject`: `Reset your ReserveHub password`, `From`: `ReserveHub <no-reply@reservehub.local>`, recipient matched, plain-text & HTML reset link present with 15-minute expiry notice). Only the SHA-256 hash was stored in MongoDB.
- **Password Change & Login Verification:** Consuming the emailed token via `POST /api/auth/reset-password` returned HTTP `200`; login with the previous password returned `401`; login with the updated password returned `200`.
- **Single-Use Enforcement:** Replaying the consumed reset token returned HTTP `400`.
- **Token Expiry Enforcement:** Issuing a second reset email via Mailpit and setting `resetPasswordExpiresAt` in the past caused `POST /api/auth/reset-password` to reject the token with HTTP `400`.
- **JWT Invalidation:** An active JWT issued before the password reset (`GET /api/auth/me` -> `200`) was rejected with HTTP `401` immediately after the reset, while a post-reset JWT returned `200`.
- **Unknown Email & SMTP Failure Resilience:** Unregistered email requests returned an identical HTTP `200` body and queued zero Mailpit messages; stopping Mailpit (`127.0.0.1:1025` closed) still returned the identical generic `200` response, logged a redacted error without credentials or reset tokens, and rolled back the un-delivered token hash in MongoDB.
- **Isolation & Regression Suite:** `reservehub` development database counts remained unchanged (`users: 7`, `resources: 17`, `bookings: 4`), `reservehub_mailpit_verify` was dropped cleanly, `.env` remains ignored by Git, and `npm.cmd test` in `server/` passed **123/123 tests across 19 suites** after isolating optional `SMTP_*` defaults in `server/tests/env.test.js`.

---

## 6. Optional Alternative: Live Gmail SMTP Setup

**Mailpit remains the recommended zero-credential local option for assessment evaluators.** If you optionally want ReserveHub to send real password reset emails to an external Gmail inbox during local testing, configure Gmail SMTPS using placeholders only in `server/.env`:

1. Enable **2-Step Verification** on the Google account used for sending.
2. Generate a **16-character Google App Password** under Google Account Security (`App passwords`)—do not use your regular Google account password.
3. Keep all unrelated variables in `server/.env` unchanged and replace only the `SMTP_*` values with:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=YOUR_GMAIL_ADDRESS
   SMTP_PASS=YOUR_GOOGLE_APP_PASSWORD
   SMTP_FROM="ReserveHub <YOUR_GMAIL_ADDRESS>"
   ```
4. Confirm `server/.env` remains excluded by `.gitignore` and never commit personal credentials or App Passwords.
5. Restart the backend (`cd server && npm run dev`) so Express reloads the updated `.env` configuration.
