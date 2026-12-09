import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;
const TEST_JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '3600';

const [{ default: app }, { default: connectDB }, { default: User }] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/User.js'),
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

const postLogin = (baseUrl, payload) =>
  fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

describe('POST /api/auth/login', () => {
  let server;
  let baseUrl;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run auth login tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await User.init();

    ({ srv: server, baseUrl } = await startServer(app));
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

  it('logs in an approved faculty user, normalizes email, returns HS256 JWT, and excludes password', async () => {
    const passwordHash = await bcrypt.hash('FacultyPass123!', 10);
    const created = await User.create({
      name: 'Dr. Priya Nair',
      email: 'priya.nair@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-1042',
      department: 'Computer Science',
    });

    const res = await postLogin(baseUrl, {
      email: '  PRIYA.NAIR@COLLEGE.EDU  ',
      password: 'FacultyPass123!',
    });

    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(typeof body.token, 'string');
    assert.equal(body.user.id, created._id.toString());
    assert.equal(body.user.email, 'priya.nair@college.edu');
    assert.equal(body.user.role, 'faculty');
    assert.equal(body.user.approvalStatus, 'approved');
    assert.equal(body.user.password, undefined);
    assert.equal(JSON.stringify(body).includes(passwordHash), false);

    const decoded = jwt.verify(body.token, TEST_JWT_SECRET, {
      algorithms: ['HS256'],
    });
    assert.equal(decoded.sub, created._id.toString());
    assert.equal(decoded.role, 'faculty');
    assert.equal(decoded.exp - decoded.iat, 3600);
  });

  it('logs in an approved club_head and admin user with correct role claims', async () => {
    const clubHash = await bcrypt.hash('ClubPass123!', 10);
    const adminHash = await bcrypt.hash('AdminPass123!', 10);

    await User.create({
      name: 'Rohan Mehta',
      email: 'rohan@college.edu',
      password: clubHash,
      role: 'club_head',
      approvalStatus: 'approved',
      institutionalId: 'CLB-208',
      department: 'Electronics',
      clubName: 'Robotics Club',
    });

    await User.create({
      name: 'College Admin',
      email: 'admin@college.edu',
      password: adminHash,
      role: 'admin',
      approvalStatus: 'approved',
    });

    const clubRes = await postLogin(baseUrl, {
      email: 'rohan@college.edu',
      password: 'ClubPass123!',
    });
    const clubBody = await clubRes.json();
    assert.equal(clubRes.status, 200);
    assert.equal(clubBody.user.clubName, 'Robotics Club');
    assert.equal(
      jwt.verify(clubBody.token, TEST_JWT_SECRET, { algorithms: ['HS256'] }).role,
      'club_head',
    );

    const adminRes = await postLogin(baseUrl, {
      email: 'admin@college.edu',
      password: 'AdminPass123!',
    });
    const adminBody = await adminRes.json();
    assert.equal(adminRes.status, 200);
    assert.equal(
      jwt.verify(adminBody.token, TEST_JWT_SECRET, { algorithms: ['HS256'] }).role,
      'admin',
    );
  });

  it('returns generic 401 for incorrect password or unknown email', async () => {
    const passwordHash = await bcrypt.hash('FacultyPass123!', 10);
    await User.create({
      name: 'Dr. Priya Nair',
      email: 'priya.nair@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-1042',
      department: 'Computer Science',
    });

    const wrongPassRes = await postLogin(baseUrl, {
      email: 'priya.nair@college.edu',
      password: 'WrongPassword123!',
    });
    const wrongPassBody = await wrongPassRes.json();

    const unknownEmailRes = await postLogin(baseUrl, {
      email: 'missing@college.edu',
      password: 'FacultyPass123!',
    });
    const unknownEmailBody = await unknownEmailRes.json();

    assert.equal(wrongPassRes.status, 401);
    assert.equal(unknownEmailRes.status, 401);
    assert.equal(wrongPassBody.success, false);
    assert.equal(unknownEmailBody.success, false);
    assert.equal(wrongPassBody.message, 'Invalid email or password');
    assert.equal(unknownEmailBody.message, 'Invalid email or password');
    assert.equal(wrongPassBody.token, undefined);
    assert.equal(unknownEmailBody.token, undefined);
  });

  it('returns 403 for pending account with valid password and 401 with wrong password', async () => {
    const passwordHash = await bcrypt.hash('PendingPass123!', 10);
    await User.create({
      name: 'Pending Faculty',
      email: 'pending@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-301',
      department: 'Physics',
    });

    const badPassRes = await postLogin(baseUrl, {
      email: 'pending@college.edu',
      password: 'WrongPassword!',
    });
    assert.equal(badPassRes.status, 401);

    const validPassRes = await postLogin(baseUrl, {
      email: 'pending@college.edu',
      password: 'PendingPass123!',
    });
    const body = await validPassRes.json();
    assert.equal(validPassRes.status, 403);
    assert.equal(body.success, false);
    assert.equal(body.token, undefined);
    assert.match(body.message, /pending/i);
  });

  it('returns 403 for rejected account with valid password and 401 with wrong password', async () => {
    const passwordHash = await bcrypt.hash('RejectedPass123!', 10);
    await User.create({
      name: 'Rejected Club Head',
      email: 'rejected@college.edu',
      password: passwordHash,
      role: 'club_head',
      approvalStatus: 'rejected',
      institutionalId: 'CLB-901',
      department: 'Civil',
      clubName: 'Photography Club',
    });

    const badPassRes = await postLogin(baseUrl, {
      email: 'rejected@college.edu',
      password: 'WrongPassword!',
    });
    assert.equal(badPassRes.status, 401);

    const validPassRes = await postLogin(baseUrl, {
      email: 'rejected@college.edu',
      password: 'RejectedPass123!',
    });
    const body = await validPassRes.json();
    assert.equal(validPassRes.status, 403);
    assert.equal(body.success, false);
    assert.equal(body.token, undefined);
    assert.match(body.message, /rejected/i);
  });

  it('returns 400 for missing, malformed, or non-string login inputs', async () => {
    for (const payload of [
      {},
      { email: 'valid@college.edu' },
      { password: 'Password123!' },
      { email: 'not-an-email', password: 'Password123!' },
      { email: 'valid@college.edu', password: '' },
      { email: { $ne: '' }, password: 'Password123!' },
      { email: 'valid@college.edu', password: { $gt: '' } },
    ]) {
      const res = await postLogin(baseUrl, payload);
      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.success, false);
      assert.equal(body.token, undefined);
    }
  });
});
