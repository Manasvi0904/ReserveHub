import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';
process.env.JWT_EXPIRES_IN = '1d';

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

describe('GET /api/auth/me', () => {
  let server;
  let baseUrl;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run auth/me tests on non-test database: ${mongoose.connection.name}`,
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

  it('returns 200 with sanitized user details and excludes sensitive fields', async () => {
    const passwordHash = await bcrypt.hash('ClubPass123!', 10);
    const created = await User.create({
      name: 'Rohan Mehta',
      email: 'rohan@college.edu',
      password: passwordHash,
      role: 'club_head',
      approvalStatus: 'approved',
      institutionalId: 'CLB-208',
      department: 'Electronics',
      clubName: 'Robotics Club',
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rohan@college.edu', password: 'ClubPass123!' }),
    });
    const { token } = await loginRes.json();

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await meRes.json();

    assert.equal(meRes.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.user.id, created._id.toString());
    assert.equal(body.user.name, 'Rohan Mehta');
    assert.equal(body.user.email, 'rohan@college.edu');
    assert.equal(body.user.role, 'club_head');
    assert.equal(body.user.approvalStatus, 'approved');
    assert.equal(body.user.institutionalId, 'CLB-208');
    assert.equal(body.user.department, 'Electronics');
    assert.equal(body.user.clubName, 'Robotics Club');

    // Sensitive / internal fields excluded
    assert.equal(body.user.password, undefined);
    assert.equal(body.user._id, undefined);
    assert.equal(body.user.__v, undefined);
    assert.equal(JSON.stringify(body).includes(passwordHash), false);
  });

  it('returns 401 for unauthenticated or invalid token requests and 403 if account becomes unapproved', async () => {
    const noTokenRes = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noTokenRes.status, 401);

    const badTokenRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badTokenRes.status, 401);

    const passwordHash = await bcrypt.hash('FacultyPass123!', 10);
    const faculty = await User.create({
      name: 'Dr. Priya Nair',
      email: 'priya@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-1042',
      department: 'Computer Science',
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'priya@college.edu', password: 'FacultyPass123!' }),
    });
    const { token } = await loginRes.json();

    await User.updateOne({ _id: faculty._id }, { $set: { approvalStatus: 'rejected' } });

    const rejectedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(rejectedRes.status, 403);
  });
});
