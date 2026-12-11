import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;
const TEST_JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '1d';

const [{ createApp }, { default: connectDB }, { default: User }, rateLimitMod] =
  await Promise.all([
    import('../app.js'),
    import('../config/db.js'),
    import('../models/User.js'),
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

describe('Security hardening: auth rate limits, Helmet headers, and body size limit', () => {
  let validUserToken;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run security tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await User.init();

    const passwordHash = await bcrypt.hash('SecurityTest@123', 10);
    await User.create({
      name: 'Security Test User',
      email: 'security-user@college.edu',
      password: passwordHash,
      role: 'faculty',
      institutionalId: 'FAC-SEC-01',
      department: 'Computer Science',
      approvalStatus: 'approved',
    });

    const helperApp = createApp();
    const { srv, baseUrl } = await startServer(helperApp);
    try {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'security-user@college.edu',
          password: 'SecurityTest@123',
        }),
      });
      const data = await res.json();
      assert.equal(res.status, 200);
      validUserToken = data.token;
    } finally {
      await closeServer(srv);
    }
  });

  after(async () => {
    if (mongoose.connection.readyState !== 0 && mongoose.connection.name === TEST_DB_NAME) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it('enforces 10/15m login rate limit with standard headers, no legacy headers, and 429 JSON', async () => {
    const isolatedApp = createApp({
      authRateLimit: { loginLimit: 10, registerLimit: 5 },
    });
    const { srv, baseUrl } = await startServer(isolatedApp);

    try {
      for (let i = 1; i <= 10; i += 1) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'security-user@college.edu',
            password: 'WrongPassword@1',
          }),
        });
        assert.equal(res.status, 401);
        assert.equal(res.headers.get('ratelimit-limit'), '10');
        assert.equal(res.headers.get('ratelimit-remaining'), String(10 - i));
        assert.equal(res.headers.get('x-ratelimit-limit'), null);
        assert.equal(res.headers.get('x-ratelimit-remaining'), null);
      }

      const blockedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'security-user@college.edu',
          password: 'SecurityTest@123',
        }),
      });
      const blockedBody = await blockedRes.json();

      assert.equal(blockedRes.status, 429);
      assert.equal(blockedBody.success, false);
      assert.equal(typeof blockedBody.message, 'string');
      assert.equal(blockedBody.message, rateLimitMod.DEFAULT_LOGIN_RATE_LIMIT.message);
      assert.equal(blockedRes.headers.get('ratelimit-remaining'), '0');
      assert.equal(blockedRes.headers.get('x-ratelimit-limit'), null);
    } finally {
      await closeServer(srv);
    }
  });

  it('enforces independent 5/15m registration limiter and leaves login & other endpoints unaffected', async () => {
    const isolatedApp = createApp({
      authRateLimit: { loginLimit: 10, registerLimit: 5 },
    });
    const { srv, baseUrl } = await startServer(isolatedApp);

    try {
      for (let i = 1; i <= 5; i += 1) {
        const res = await fetch(`${baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 400);
        assert.equal(res.headers.get('ratelimit-limit'), '5');
        assert.equal(res.headers.get('ratelimit-remaining'), String(5 - i));
        assert.equal(res.headers.get('x-ratelimit-limit'), null);
      }

      const blockedReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Blocked User',
          email: 'blocked-reg@college.edu',
          password: 'ValidPassword@123',
          role: 'faculty',
          institutionalId: 'FAC-SEC-99',
          department: 'Physics',
        }),
      });
      const blockedBody = await blockedReg.json();

      assert.equal(blockedReg.status, 429);
      assert.equal(blockedBody.success, false);
      assert.equal(blockedBody.message, rateLimitMod.DEFAULT_REGISTER_RATE_LIMIT.message);

      // Login endpoint uses its own independent limiter
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'security-user@college.edu',
          password: 'SecurityTest@123',
        }),
      });
      assert.equal(loginRes.status, 200);
      assert.equal(loginRes.headers.get('ratelimit-limit'), '10');

      // Unrelated endpoints remain unaffected
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers.get('ratelimit-limit'), null);

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${validUserToken}` },
      });
      assert.equal(meRes.status, 200);

      const resourcesRes = await fetch(`${baseUrl}/api/resources`, {
        headers: { Authorization: `Bearer ${validUserToken}` },
      });
      assert.equal(resourcesRes.status, 200);
    } finally {
      await closeServer(srv);
    }
  });

  it('enforces production rate limits (10 login / 5 register) when NODE_ENV=production', () => {
    const script = `
      import('./app.js').then(({ createApp }) => {
        const prodApp = createApp();
        const srv = prodApp.listen(0, '127.0.0.1', async () => {
          const { port } = srv.address();
          const loginRes = await fetch('http://127.0.0.1:' + port + '/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          const regRes = await fetch('http://127.0.0.1:' + port + '/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          console.log(JSON.stringify({
            trustProxy: prodApp.get('trust proxy'),
            loginLimit: loginRes.headers.get('ratelimit-limit'),
            registerLimit: regRes.headers.get('ratelimit-limit'),
          }));
          srv.closeAllConnections?.();
          srv.close();
        });
      });
    `;

    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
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

    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout.trim());
    assert.equal(parsed.trustProxy, false);
    assert.equal(parsed.loginLimit, '10');
    assert.equal(parsed.registerLimit, '5');
  });

  it('sets Helmet security headers, disables X-Powered-By, keeps trust proxy off, and preserves CORS', async () => {
    const isolatedApp = createApp();
    assert.equal(isolatedApp.get('trust proxy'), false);

    const { srv, baseUrl } = await startServer(isolatedApp);
    try {
      const res = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'http://localhost:5173' },
      });

      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-powered-by'), null);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.ok(res.headers.get('referrer-policy'));
      assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    } finally {
      await closeServer(srv);
    }
  });

  it('returns HTTP 413 JSON for payloads exceeding 16kb JSON body limit', async () => {
    const isolatedApp = createApp();
    const { srv, baseUrl } = await startServer(isolatedApp);

    try {
      const oversizedPayload = JSON.stringify({
        email: 'security-user@college.edu',
        password: 'SecurityTest@123',
        padding: 'a'.repeat(20 * 1024),
      });

      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversizedPayload,
      });
      const body = await res.json();

      assert.equal(res.status, 413);
      assert.equal(body.success, false);
      assert.equal(body.message, 'Request payload is too large');
    } finally {
      await closeServer(srv);
    }
  });
});
