import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;
const TEST_JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '1d';

const [
  { default: connectDB },
  { default: User },
  { protect, authorizeRoles },
  { notFound, errorHandler },
] = await Promise.all([
  import('../config/db.js'),
  import('../models/User.js'),
  import('../middleware/authMiddleware.js'),
  import('../middleware/errorMiddleware.js'),
]);

const SYNTHETIC_HASH = '$2b$10$syntheticTestHashOnlyNotARealPassword00000000000000000';

const signTestToken = (payload, secret = TEST_JWT_SECRET, options = {}) =>
  jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: '1h',
    ...options,
  });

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

describe('Authentication and role authorization middleware', () => {
  let server;
  let baseUrl;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run auth middleware tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await User.init();

    const testApp = express();
    testApp.use(express.json());

    testApp.get('/test/protected', protect, (req, res) => {
      res.status(200).json({ success: true, user: req.user });
    });

    testApp.get('/test/admin-only', protect, authorizeRoles('admin'), (req, res) => {
      res.status(200).json({ success: true, role: req.user.role });
    });

    testApp.get(
      '/test/requester-only',
      protect,
      authorizeRoles('faculty', 'club_head'),
      (req, res) => {
        res.status(200).json({ success: true, role: req.user.role });
      },
    );

    testApp.get('/test/unauthenticated-role-check', authorizeRoles('admin'), (_req, res) => {
      res.status(200).json({ success: true });
    });

    testApp.get(
      '/test/unapproved-role-check',
      (req, _res, next) => {
        req.user = {
          id: new mongoose.Types.ObjectId().toString(),
          role: 'admin',
          approvalStatus: 'pending',
        };
        next();
      },
      authorizeRoles('admin'),
      (_req, res) => {
        res.status(200).json({ success: true });
      },
    );

    testApp.use(notFound);
    testApp.use(errorHandler);

    ({ srv: server, baseUrl } = await startServer(testApp));
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  after(async () => {
    await closeServer(server);
    if (mongoose.connection.readyState !== 0) {
      if (mongoose.connection.name === TEST_DB_NAME) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.connection.close();
    }
  });

  it('authenticates valid Bearer JWT for an approved user without exposing password', async () => {
    const user = await User.create({
      name: 'Dr. Priya Nair',
      email: 'priya@college.edu',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-1042',
      department: 'Computer Science',
    });

    const token = signTestToken({ sub: user._id.toString(), role: user.role });

    const res = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.user.id, user._id.toString());
    assert.equal(body.user.role, 'faculty');
    assert.equal(body.user.password, undefined);
  });

  it('returns 401 for missing, malformed, invalid, or expired tokens', async () => {
    const userId = new mongoose.Types.ObjectId().toString();

    const missingRes = await fetch(`${baseUrl}/test/protected`);
    assert.equal(missingRes.status, 401);

    for (const authHeader of [
      'Basic dXNlcjpwYXNz',
      'Bearer',
      'Bearer token extra',
      'bearer',
    ]) {
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { Authorization: authHeader },
      });
      assert.equal(res.status, 401);
    }

    const noExpToken = jwt.sign(
      { sub: userId, role: 'faculty' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const noExpRes = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${noExpToken}` },
    });
    assert.equal(noExpRes.status, 401);

    const wrongSecretToken = signTestToken({ sub: userId, role: 'faculty' }, 'wrong-secret-key-at-least-32-bytes!');
    const wrongSecretRes = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${wrongSecretToken}` },
    });
    assert.equal(wrongSecretRes.status, 401);

    const badSubToken = signTestToken({ sub: 'not-a-valid-objectid', role: 'faculty' });
    const badSubRes = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${badSubToken}` },
    });
    assert.equal(badSubRes.status, 401);

    const expiredToken = signTestToken({ sub: userId, role: 'faculty' }, TEST_JWT_SECRET, {
      expiresIn: -10,
    });
    const expiredRes = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    const expiredBody = await expiredRes.json();
    assert.equal(expiredRes.status, 401);
    assert.match(expiredBody.message, /expired/i);
  });

  it('returns 401 when the authenticated user has been deleted', async () => {
    const user = await User.create({
      name: 'Deleted User',
      email: 'deleted@college.edu',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-404',
      department: 'Physics',
    });

    const token = signTestToken({ sub: user._id.toString(), role: user.role });
    await User.deleteOne({ _id: user._id });

    const res = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 401);
  });

  it('returns 403 when user approvalStatus is pending or rejected', async () => {
    const user = await User.create({
      name: 'Status Changed User',
      email: 'status@college.edu',
      password: SYNTHETIC_HASH,
      role: 'club_head',
      approvalStatus: 'approved',
      institutionalId: 'CLB-222',
      department: 'ECE',
      clubName: 'AI Club',
    });

    const token = signTestToken({ sub: user._id.toString(), role: user.role });

    await User.updateOne({ _id: user._id }, { $set: { approvalStatus: 'pending' } });
    const pendingRes = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(pendingRes.status, 403);

    await User.updateOne({ _id: user._id }, { $set: { approvalStatus: 'rejected' } });
    const rejectedRes = await fetch(`${baseUrl}/test/protected`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(rejectedRes.status, 403);
  });

  it('enforces authorizeRoles for allowed and disallowed roles and unauthenticated requests', async () => {
    const unauthRes = await fetch(`${baseUrl}/test/unauthenticated-role-check`);
    assert.equal(unauthRes.status, 401);

    const [admin, faculty, clubHead] = await User.create([
      {
        name: 'Admin User',
        email: 'admin@college.edu',
        password: SYNTHETIC_HASH,
        role: 'admin',
        approvalStatus: 'approved',
      },
      {
        name: 'Faculty User',
        email: 'faculty@college.edu',
        password: SYNTHETIC_HASH,
        role: 'faculty',
        approvalStatus: 'approved',
        institutionalId: 'FAC-1',
        department: 'CSE',
      },
      {
        name: 'Club Head User',
        email: 'club@college.edu',
        password: SYNTHETIC_HASH,
        role: 'club_head',
        approvalStatus: 'approved',
        institutionalId: 'CLB-1',
        department: 'CSE',
        clubName: 'Code Club',
      },
    ]);

    const adminToken = signTestToken({ sub: admin._id.toString(), role: 'admin' });
    const facultyToken = signTestToken({ sub: faculty._id.toString(), role: 'faculty' });
    const clubToken = signTestToken({ sub: clubHead._id.toString(), role: 'club_head' });

    assert.equal(
      (await fetch(`${baseUrl}/test/admin-only`, { headers: { Authorization: `Bearer ${adminToken}` } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${baseUrl}/test/admin-only`, { headers: { Authorization: `Bearer ${facultyToken}` } })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/test/admin-only`, { headers: { Authorization: `Bearer ${clubToken}` } })).status,
      403,
    );

    assert.equal(
      (await fetch(`${baseUrl}/test/requester-only`, { headers: { Authorization: `Bearer ${facultyToken}` } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${baseUrl}/test/requester-only`, { headers: { Authorization: `Bearer ${clubToken}` } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${baseUrl}/test/requester-only`, { headers: { Authorization: `Bearer ${adminToken}` } })).status,
      403,
    );
  });

  it('enforces current database role rather than trusting spoofed JWT role claims', async () => {
    const faculty = await User.create({
      name: 'Faculty With Spoofed Token',
      email: 'spoof@college.edu',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-888',
      department: 'Mathematics',
    });

    // JWT claims role: 'admin', while database record has role: 'faculty'
    const spoofedToken = signTestToken({
      sub: faculty._id.toString(),
      role: 'admin',
    });

    const adminRes = await fetch(`${baseUrl}/test/admin-only`, {
      headers: { Authorization: `Bearer ${spoofedToken}` },
    });
    assert.equal(adminRes.status, 403);

    const requesterRes = await fetch(`${baseUrl}/test/requester-only`, {
      headers: { Authorization: `Bearer ${spoofedToken}` },
    });
    const requesterBody = await requesterRes.json();
    assert.equal(requesterRes.status, 200);
    assert.equal(requesterBody.role, 'faculty');
  });

  it('accepts case-insensitive Bearer schemes (bearer / BEARER) for valid tokens', async () => {
    const user = await User.create({
      name: 'Case Insensitive User',
      email: 'case@college.edu',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-501',
      department: 'IT',
    });

    const token = signTestToken({ sub: user._id.toString(), role: user.role });

    for (const scheme of ['bearer', 'BEARER', 'BeArEr']) {
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { Authorization: `${scheme} ${token}` },
      });
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.user.id, user._id.toString());
    }
  });

  it('rejects non-approved req.user inside authorizeRoles even with a permitted role', async () => {
    const res = await fetch(`${baseUrl}/test/unapproved-role-check`);
    const body = await res.json();
    assert.equal(res.status, 403);
    assert.equal(body.success, false);
  });
});
