import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;
const TEST_JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';
const TEST_CLIENT_URL = 'http://localhost:5173';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = TEST_CLIENT_URL;
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '1d';

const [
  { default: app, createApp },
  { default: connectDB },
  { default: User },
  { FORGOT_PASSWORD_GENERIC_MESSAGE },
  { resetEmailTransportForTests, setEmailTransportForTests },
  rateLimitMod,
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/User.js'),
  import('../services/authService.js'),
  import('../services/emailService.js'),
  import('../middleware/rateLimitMiddleware.js'),
]);

const startServer = (expressApp) =>
  new Promise((resolve) => {
    const srv = expressApp.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      resolve({ srv, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

const closeServer = (srv) =>
  new Promise((resolve) => {
    if (!srv) return resolve();
    srv.closeAllConnections?.();
    srv.close(() => resolve());
  });

const postJson = (baseUrl, path, payload) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

const createCapturingDevTransport = () => {
  const jsonMailer = nodemailer.createTransport({ jsonTransport: true });
  const sentMessages = [];

  return {
    sentMessages,
    transport: {
      sendMail: async (mailOptions) => {
        const info = await jsonMailer.sendMail(mailOptions);
        const parsed = JSON.parse(info.message);
        sentMessages.push({
          ...mailOptions,
          serialized: parsed,
        });
        return info;
      },
    },
  };
};

const extractTokenFromResetMail = (mail) => {
  const match = /http:\/\/localhost:5173\/reset-password\?token=([a-f0-9]{64})/i.exec(
    mail.text || '',
  );
  assert.ok(match, 'Expected reset link with 64-char hex token in email body');
  return match[1];
};

describe('Password recovery endpoints (/api/auth/forgot-password & /api/auth/reset-password)', () => {
  let server;
  let baseUrl;
  let capture;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run password recovery tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await User.init();

    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await User.deleteMany({});
    capture = createCapturingDevTransport();
    setEmailTransportForTests(capture.transport);
  });

  after(async () => {
    resetEmailTransportForTests();
    await closeServer(server);
    if (mongoose.connection.readyState !== 0) {
      if (mongoose.connection.name === TEST_DB_NAME) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.connection.close();
    }
  });

  it('returns identical generic 200 responses for existing and non-existing emails without storing plaintext tokens', async () => {
    const passwordHash = await bcrypt.hash('OriginalPass@123', 10);
    await User.create({
      name: 'Dr. Priya Nair',
      email: 'priya.nair@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-1042',
      department: 'Computer Science',
    });

    const beforeRequest = Date.now();
    const existingRes = await postJson(baseUrl, '/api/auth/forgot-password', {
      email: '  PRIYA.NAIR@COLLEGE.EDU  ',
    });
    const existingBody = await existingRes.json();

    assert.equal(existingRes.status, 200);
    assert.deepEqual(existingBody, {
      success: true,
      message: FORGOT_PASSWORD_GENERIC_MESSAGE,
    });
    assert.equal(capture.sentMessages.length, 1);

    const rawToken = extractTokenFromResetMail(capture.sentMessages[0]);
    const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    // Stored record has SHA-256 hash (~15 min expiry) and omits reset fields in normal queries
    const normalDoc = await User.findOne({ email: 'priya.nair@college.edu' }).lean();
    assert.equal(normalDoc.resetPasswordTokenHash, undefined);
    assert.equal(normalDoc.resetPasswordExpiresAt, undefined);

    const secretDoc = await User.findOne({ email: 'priya.nair@college.edu' })
      .select('+resetPasswordTokenHash +resetPasswordExpiresAt')
      .lean();
    assert.equal(secretDoc.resetPasswordTokenHash, expectedHash);
    assert.notEqual(secretDoc.resetPasswordTokenHash, rawToken);
    const ttlMs = new Date(secretDoc.resetPasswordExpiresAt).getTime() - beforeRequest;
    assert.ok(ttlMs > 14 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 5000);

    // Non-existing email returns the exact same generic success response and sends zero emails
    const missingRes = await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'unknown.person@college.edu',
    });
    const missingBody = await missingRes.json();

    assert.equal(missingRes.status, 200);
    assert.deepEqual(missingBody, existingBody);
    assert.equal(capture.sentMessages.length, 1);
  });

  it('resets password cleanly, invalidates old password, invalidates token, and preserves approvalStatus/role', async () => {
    const oldPasswordHash = await bcrypt.hash('OldFaculty@123', 10);
    await User.create({
      name: 'Approved Faculty',
      email: 'approved.faculty@college.edu',
      password: oldPasswordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-2010',
      department: 'Computer Science',
    });

    const pendingPasswordHash = await bcrypt.hash('OldPending@123', 10);
    await User.create({
      name: 'Pending Club Head',
      email: 'pending.club@college.edu',
      password: pendingPasswordHash,
      role: 'club_head',
      approvalStatus: 'pending',
      institutionalId: 'CLB-301',
      department: 'Electronics',
      clubName: 'Robotics Club',
    });

    // Reset approved faculty password
    const forgotRes = await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'approved.faculty@college.edu',
    });
    assert.equal(forgotRes.status, 200);
    const facultyToken = extractTokenFromResetMail(capture.sentMessages[0]);

    const resetRes = await postJson(baseUrl, '/api/auth/reset-password', {
      token: facultyToken,
      password: 'NewFaculty@456',
    });
    const resetBody = await resetRes.json();

    assert.equal(resetRes.status, 200);
    assert.equal(resetBody.success, true);

    // Token fields must be cleared after successful reset
    const afterDoc = await User.findOne({ email: 'approved.faculty@college.edu' })
      .select('+resetPasswordTokenHash +resetPasswordExpiresAt')
      .lean();
    assert.equal(afterDoc.resetPasswordTokenHash, undefined);
    assert.equal(afterDoc.resetPasswordExpiresAt, undefined);
    assert.equal(afterDoc.role, 'faculty');
    assert.equal(afterDoc.approvalStatus, 'approved');

    // Old password no longer works; new password succeeds
    const oldLogin = await postJson(baseUrl, '/api/auth/login', {
      email: 'approved.faculty@college.edu',
      password: 'OldFaculty@123',
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await postJson(baseUrl, '/api/auth/login', {
      email: 'approved.faculty@college.edu',
      password: 'NewFaculty@456',
    });
    const newLoginBody = await newLogin.json();
    assert.equal(newLogin.status, 200);
    assert.ok(newLoginBody.token);

    // Pending account reset must NOT approve the pending account
    const pendingForgot = await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'pending.club@college.edu',
    });
    assert.equal(pendingForgot.status, 200);
    const pendingToken = extractTokenFromResetMail(capture.sentMessages[1]);

    const pendingReset = await postJson(baseUrl, '/api/auth/reset-password', {
      token: pendingToken,
      password: 'NewPending@456',
    });
    assert.equal(pendingReset.status, 200);

    const pendingLogin = await postJson(baseUrl, '/api/auth/login', {
      email: 'pending.club@college.edu',
      password: 'NewPending@456',
    });
    assert.equal(pendingLogin.status, 403);
  });

  it('rejects reusing a consumed token both sequentially and concurrently', async () => {
    const passwordHash = await bcrypt.hash('InitialPass@123', 10);
    await User.create({
      name: 'Race Test User',
      email: 'race.user@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-4040',
      department: 'Mechanical',
    });

    await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'race.user@college.edu',
    });
    const rawToken = extractTokenFromResetMail(capture.sentMessages[0]);

    // Concurrent attempt: strictly one 200 and one 400
    const [resA, resB] = await Promise.all([
      postJson(baseUrl, '/api/auth/reset-password', {
        token: rawToken,
        password: 'UpdatedFirst@123',
      }),
      postJson(baseUrl, '/api/auth/reset-password', {
        token: rawToken,
        password: 'UpdatedSecond@123',
      }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 400]);

    // Sequential reuse also fails with 400
    const reuseRes = await postJson(baseUrl, '/api/auth/reset-password', {
      token: rawToken,
      password: 'UpdatedThird@123',
    });
    const reuseBody = await reuseRes.json();
    assert.equal(reuseRes.status, 400);
    assert.equal(reuseBody.success, false);
    assert.match(reuseBody.message, /invalid or expired/i);
  });

  it('rejects invalid and expired tokens without modifying password', async () => {
    const passwordHash = await bcrypt.hash('KeepSamePass@123', 10);
    const expiredToken = crypto.randomBytes(32).toString('hex');
    const expiredHash = crypto.createHash('sha256').update(expiredToken).digest('hex');

    await User.create({
      name: 'Expired Token User',
      email: 'expired.user@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-5050',
      department: 'Civil',
      resetPasswordTokenHash: expiredHash,
      resetPasswordExpiresAt: new Date(Date.now() - 60 * 1000),
    });

    for (const badToken of [
      'not-a-valid-hex-token',
      crypto.randomBytes(32).toString('hex'),
      expiredToken,
    ]) {
      const res = await postJson(baseUrl, '/api/auth/reset-password', {
        token: badToken,
        password: 'AnotherValidPass@123',
      });
      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.success, false);
    }

    // Existing password still works
    const loginRes = await postJson(baseUrl, '/api/auth/login', {
      email: 'expired.user@college.edu',
      password: 'KeepSamePass@123',
    });
    assert.equal(loginRes.status, 200);
  });

  it('enforces password policy (8 chars to 72 UTF-8 bytes) and rejects invalid/unexpected fields', async () => {
    await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'missing@college.edu',
    });

    const badForgot = await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'bad-email-format',
    });
    assert.equal(badForgot.status, 400);

    const extraForgot = await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'user@college.edu',
      unexpected: 'value',
    });
    assert.equal(extraForgot.status, 400);

    const validShapeToken = crypto.randomBytes(32).toString('hex');
    for (const badPassword of ['short7!', '€'.repeat(25), 'a'.repeat(73), 12345678]) {
      const res = await postJson(baseUrl, '/api/auth/reset-password', {
        token: validShapeToken,
        password: badPassword,
      });
      assert.equal(res.status, 400);
    }

    const adminFieldAttempt = await postJson(baseUrl, '/api/auth/reset-password', {
      token: validShapeToken,
      password: 'ValidPassword@123',
      approvalStatus: 'approved',
    });
    assert.equal(adminFieldAttempt.status, 403);
  });

  it('returns generic 200 without enumeration, rolls back token, and logs sanitized error when SMTP fails', async () => {
    const passwordHash = await bcrypt.hash('SmtpFailPass@123', 10);
    await User.create({
      name: 'SMTP Failure User',
      email: 'smtp.fail@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-6060',
      department: 'Physics',
    });

    setEmailTransportForTests({
      sendMail: async () => {
        throw new Error('ECONNREFUSED https://reservehub.example/reset-password?token=' + 'a'.repeat(64));
      },
    });

    const loggedErrors = [];
    const originalConsoleError = console.error;
    console.error = (...args) => {
      loggedErrors.push(args.join(' '));
    };

    try {
      const res = await postJson(baseUrl, '/api/auth/forgot-password', {
        email: 'smtp.fail@college.edu',
      });
      const body = await res.json();

      // Public response stays identical to unknown-email requests
      assert.equal(res.status, 200);
      assert.deepEqual(body, {
        success: true,
        message: FORGOT_PASSWORD_GENERIC_MESSAGE,
      });

      // Internal log captures failure cleanly without exposing URLs or 64-hex tokens
      assert.equal(loggedErrors.length, 1);
      assert.match(loggedErrors[0], /Password reset email delivery failed:/);
      assert.equal(loggedErrors[0].includes('a'.repeat(64)), false);
      assert.equal(loggedErrors[0].includes('https://reservehub.example'), false);

      // Rolled back reset token fields in database
      const userDoc = await User.findOne({ email: 'smtp.fail@college.edu' })
        .select('+resetPasswordTokenHash +resetPasswordExpiresAt')
        .lean();
      assert.equal(userDoc.resetPasswordTokenHash, undefined);
      assert.equal(userDoc.resetPasswordExpiresAt, undefined);
    } finally {
      console.error = originalConsoleError;
    }
  });

  it('invalidates prior JWTs via atomic tokenVersion increment and preserves legacy user compatibility', async () => {
    const passwordHash = await bcrypt.hash('BeforeReset@123', 10);
    const created = await User.create({
      name: 'Session Revoke User',
      email: 'session.revoke@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-7070',
      department: 'Computer Science',
    });

    // Legacy user document missing tokenVersion works with pre-upgrade JWTs lacking tokenVersion
    await User.collection.updateOne(
      { _id: created._id },
      { $unset: { tokenVersion: 1 } },
    );

    const legacyJwt = jwt.sign(
      { sub: created._id.toString(), role: 'faculty' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    const beforeMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${legacyJwt}` },
    });
    assert.equal(beforeMe.status, 200);

    // Log in normally and confirm fresh JWT works before reset
    const loginBefore = await postJson(baseUrl, '/api/auth/login', {
      email: 'session.revoke@college.edu',
      password: 'BeforeReset@123',
    });
    const { token: freshJwtBeforeReset } = await loginBefore.json();
    assert.equal(loginBefore.status, 200);

    const meBeforeReset = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${freshJwtBeforeReset}` },
    });
    assert.equal(meBeforeReset.status, 200);

    // Complete password reset
    await postJson(baseUrl, '/api/auth/forgot-password', {
      email: 'session.revoke@college.edu',
    });
    const resetToken = extractTokenFromResetMail(capture.sentMessages[0]);
    const resetRes = await postJson(baseUrl, '/api/auth/reset-password', {
      token: resetToken,
      password: 'AfterReset@456',
    });
    assert.equal(resetRes.status, 200);

    // tokenVersion incremented from legacy undefined (0) -> 1
    const updatedDoc = await User.findById(created._id).lean();
    assert.equal(updatedDoc.tokenVersion, 1);

    // Both legacy JWT and pre-reset JWT are now rejected with 401
    const legacyAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${legacyJwt}` },
    });
    assert.equal(legacyAfter.status, 401);

    const preResetAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${freshJwtBeforeReset}` },
    });
    assert.equal(preResetAfter.status, 401);

    // Re-authenticating with the new password issues a valid tokenVersion=1 JWT
    const loginAfter = await postJson(baseUrl, '/api/auth/login', {
      email: 'session.revoke@college.edu',
      password: 'AfterReset@456',
    });
    const { token: freshJwtAfterReset } = await loginAfter.json();
    assert.equal(loginAfter.status, 200);

    const meAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${freshJwtAfterReset}` },
    });
    assert.equal(meAfter.status, 200);
  });

  it('keeps newer concurrent forgot-password token intact when an earlier SMTP request fails', async () => {
    const passwordHash = await bcrypt.hash('ConcurrentMail@123', 10);
    await User.create({
      name: 'Concurrent Mail User',
      email: 'concurrent.mail@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-8080',
      department: 'Electronics',
    });

    const jsonMailer = nodemailer.createTransport({ jsonTransport: true });
    let callNumber = 0;
    let triggerFailReject;
    const reqAFailingGate = new Promise((_resolve, reject) => {
      triggerFailReject = reject;
    });
    let reqASentStarted;
    const reqAStartedPromise = new Promise((resolve) => {
      reqASentStarted = resolve;
    });

    setEmailTransportForTests({
      sendMail: async (mailOptions) => {
        callNumber += 1;
        if (callNumber === 1) {
          reqASentStarted();
          return reqAFailingGate;
        }
        const info = await jsonMailer.sendMail(mailOptions);
        capture.sentMessages.push(mailOptions);
        return info;
      },
    });

    const originalConsoleError = console.error;
    console.error = () => {};

    try {
      const reqA = postJson(baseUrl, '/api/auth/forgot-password', {
        email: 'concurrent.mail@college.edu',
      });
      await reqAStartedPromise;

      const reqB = await postJson(baseUrl, '/api/auth/forgot-password', {
        email: 'concurrent.mail@college.edu',
      });
      assert.equal(reqB.status, 200);

      triggerFailReject(new Error('Simulated transient Request A failure'));
      const resA = await reqA;
      assert.equal(resA.status, 200);

      // Request B's token must still remain usable for password reset
      const tokenB = extractTokenFromResetMail(capture.sentMessages[0]);
      const resetRes = await postJson(baseUrl, '/api/auth/reset-password', {
        token: tokenB,
        password: 'NewConcurrent@456',
      });
      assert.equal(resetRes.status, 200);
    } finally {
      console.error = originalConsoleError;
    }
  });

  it('enforces independent 5/15m forgot-password and 10/15m reset-password rate limits returning 429', async () => {
    const isolatedApp = createApp({
      authRateLimit: {
        loginLimit: 10,
        registerLimit: 5,
        forgotPasswordLimit: 5,
        resetPasswordLimit: 10,
      },
    });
    const { srv, baseUrl: isolatedUrl } = await startServer(isolatedApp);

    try {
      for (let i = 1; i <= 5; i += 1) {
        const res = await postJson(isolatedUrl, '/api/auth/forgot-password', {
          email: 'rate-limit@college.edu',
        });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('ratelimit-limit'), '5');
        assert.equal(res.headers.get('ratelimit-remaining'), String(5 - i));
        assert.equal(res.headers.get('x-ratelimit-limit'), null);
      }

      const blockedForgot = await postJson(isolatedUrl, '/api/auth/forgot-password', {
        email: 'rate-limit@college.edu',
      });
      const blockedForgotBody = await blockedForgot.json();
      assert.equal(blockedForgot.status, 429);
      assert.equal(blockedForgotBody.success, false);
      assert.equal(
        blockedForgotBody.message,
        rateLimitMod.DEFAULT_FORGOT_PASSWORD_RATE_LIMIT.message,
      );

      for (let i = 1; i <= 10; i += 1) {
        const res = await postJson(isolatedUrl, '/api/auth/reset-password', {
          token: 'invalid-short',
          password: 'ValidPassword@123',
        });
        assert.equal(res.status, 400);
        assert.equal(res.headers.get('ratelimit-limit'), '10');
        assert.equal(res.headers.get('ratelimit-remaining'), String(10 - i));
      }

      const blockedReset = await postJson(isolatedUrl, '/api/auth/reset-password', {
        token: 'invalid-short',
        password: 'ValidPassword@123',
      });
      const blockedResetBody = await blockedReset.json();
      assert.equal(blockedReset.status, 429);
      assert.equal(blockedResetBody.success, false);
      assert.equal(
        blockedResetBody.message,
        rateLimitMod.DEFAULT_RESET_PASSWORD_RATE_LIMIT.message,
      );
    } finally {
      await closeServer(srv);
    }

    // Confirm production limits without test overrides
    const script = `
      import('./app.js').then(({ createApp }) => {
        const prodApp = createApp();
        const srv = prodApp.listen(0, '127.0.0.1', async () => {
          const { port } = srv.address();
          const fRes = await fetch('http://127.0.0.1:' + port + '/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          const rRes = await fetch('http://127.0.0.1:' + port + '/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          console.log(JSON.stringify({
            forgotLimit: fRes.headers.get('ratelimit-limit'),
            resetLimit: rRes.headers.get('ratelimit-limit'),
          }));
          srv.closeAllConnections?.();
          srv.close();
        });
      });
    `;

    const proc = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        MONGO_URI: TEST_MONGO_URI,
        CLIENT_URL: 'https://reservehub.example.com',
        JWT_SECRET: TEST_JWT_SECRET,
        JWT_EXPIRES_IN: '1d',
      },
      encoding: 'utf8',
    });

    assert.equal(proc.status, 0, proc.stderr);
    const prodLimits = JSON.parse(proc.stdout.trim());
    assert.equal(prodLimits.forgotLimit, '5');
    assert.equal(prodLimits.resetLimit, '10');
  });
});
