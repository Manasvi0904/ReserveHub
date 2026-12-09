import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/reservehub_test';
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';
process.env.JWT_EXPIRES_IN = '1d';

const [{ default: app }, { default: AppError }, { notFound, errorHandler }] =
  await Promise.all([
    import('../app.js'),
    import('../utils/AppError.js'),
    import('../middleware/errorMiddleware.js'),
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
    srv.close(() => resolve());
  });

describe('Express API, health endpoint, CORS, and error handling', () => {
  let appServer;
  let appBaseUrl;
  let harnessServer;
  let harnessBaseUrl;

  before(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }

    ({ srv: appServer, baseUrl: appBaseUrl } = await startServer(app));

    const harnessApp = express();
    harnessApp.use(express.json());
    harnessApp.get('/test-app-error', (_req, _res, next) => {
      next(new AppError('Requested slot is unavailable', 409));
    });
    harnessApp.get('/test-unexpected-error', (_req, _res, next) => {
      next(new Error('mongodb://internalUser:SecretPass@127.0.0.1:27017/reservehub'));
    });
    harnessApp.use(notFound);
    harnessApp.use(errorHandler);

    ({ srv: harnessServer, baseUrl: harnessBaseUrl } = await startServer(harnessApp));
  });

  after(async () => {
    await closeServer(appServer);
    await closeServer(harnessServer);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  });

  it('returns HTTP 503 on GET /api/health when MongoDB is disconnected', async () => {
    assert.equal(mongoose.connection.readyState, 0);

    const res = await fetch(`${appBaseUrl}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 503);
    assert.equal(body.success, false);
    assert.equal(body.status, 'degraded');
    assert.equal(body.database, 'disconnected');
    assert.equal(typeof body.message, 'string');
    assert.equal(typeof body.uptime, 'number');
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
    assert.equal(JSON.stringify(body).includes('mongodb://'), false);
  });

  it('returns HTTP 200 on GET /api/health when MongoDB is connected', async () => {
    await mongoose.connect(TEST_MONGO_URI);
    try {
      assert.equal(mongoose.connection.name, 'reservehub_test');

      const res = await fetch(`${appBaseUrl}/api/health`);
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.status, 'ok');
      assert.equal(body.message, 'ReserveHub API is running');
      assert.equal(body.database, 'connected');
      assert.equal(typeof body.uptime, 'number');
      assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
    } finally {
      await mongoose.connection.close();
    }
  });

  it('returns configured CORS origin header for allowed origin and omits for disallowed origin', async () => {
    const allowedRes = await fetch(`${appBaseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(allowedRes.headers.get('access-control-allow-credentials'), null);

    const disallowedRes = await fetch(`${appBaseUrl}/api/health`, {
      headers: { Origin: 'https://untrusted.example.com' },
    });
    assert.notEqual(
      disallowedRes.headers.get('access-control-allow-origin'),
      'https://untrusted.example.com',
    );
    assert.notEqual(disallowedRes.headers.get('access-control-allow-origin'), '*');
  });

  it('returns HTTP 404 with safe JSON format for unknown routes', async () => {
    const res = await fetch(`${appBaseUrl}/api/unknown-endpoint?token=secret123`);
    const body = await res.json();

    assert.equal(res.status, 404);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Route not found: GET /api/unknown-endpoint');
    assert.equal(JSON.stringify(body).includes('secret123'), false);
  });

  it('returns HTTP 400 for malformed JSON request bodies', async () => {
    const res = await fetch(`${appBaseUrl}/api/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":',
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Malformed JSON request body');
  });

  it('handles custom AppError instances with their operational status codes', async () => {
    const res = await fetch(`${harnessBaseUrl}/test-app-error`);
    const body = await res.json();

    assert.equal(res.status, 409);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Requested slot is unavailable');
  });

  it('returns safe HTTP 500 response without leaking internal details on unexpected errors', async () => {
    const originalConsoleError = console.error;
    console.error = () => {};
    try {
      const res = await fetch(`${harnessBaseUrl}/test-unexpected-error`);
      const body = await res.json();

      assert.equal(res.status, 500);
      assert.equal(body.success, false);
      assert.equal(body.message, 'Internal server error');
      const serialized = JSON.stringify(body);
      assert.equal(serialized.includes('SecretPass'), false);
      assert.equal(serialized.includes('mongodb://'), false);
    } finally {
      console.error = originalConsoleError;
    }
  });
});
