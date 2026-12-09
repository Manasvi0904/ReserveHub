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

const postRegister = (baseUrl, payload) =>
  fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

describe('POST /api/auth/register', () => {
  let server;
  let baseUrl;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run auth tests on non-test database: ${mongoose.connection.name}`,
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

  it('registers a faculty user with pending approvalStatus, hashed password, and no token', async () => {
    const res = await postRegister(baseUrl, {
      name: '  Dr. Priya Nair  ',
      email: '  Priya.Nair@College.EDU  ',
      password: 'Password123!',
      role: 'faculty',
      institutionalId: '  FAC-1042  ',
      department: '  Computer Science  ',
    });

    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.equal(body.token, undefined);
    assert.equal(body.user.name, 'Dr. Priya Nair');
    assert.equal(body.user.email, 'priya.nair@college.edu');
    assert.equal(body.user.role, 'faculty');
    assert.equal(body.user.approvalStatus, 'pending');
    assert.equal(body.user.institutionalId, 'FAC-1042');
    assert.equal(body.user.department, 'Computer Science');
    assert.equal(body.user.clubName, undefined);
    assert.equal(body.user.password, undefined);

    const saved = await User.findById(body.user.id).select('+password').lean();
    assert.ok(saved);
    assert.notEqual(saved.password, 'Password123!');
    assert.equal(await bcrypt.compare('Password123!', saved.password), true);
  });

  it('registers a club_head user with required clubName and omits sensitive fields', async () => {
    const res = await postRegister(baseUrl, {
      name: 'Rohan Mehta',
      email: 'rohan.mehta@college.edu',
      password: 'ClubPassword99!',
      role: 'club_head',
      institutionalId: 'CLB-208',
      department: 'Electronics',
      clubName: '  Robotics Club  ',
    });

    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.equal(body.token, undefined);
    assert.equal(body.user.role, 'club_head');
    assert.equal(body.user.approvalStatus, 'pending');
    assert.equal(body.user.clubName, 'Robotics Club');
    assert.equal(body.user.password, undefined);

    const saved = await User.findById(body.user.id).select('+password').lean();
    assert.equal(await bcrypt.compare('ClubPassword99!', saved.password), true);
  });

  it('rejects duplicate email registrations case-insensitively and under concurrent requests', async () => {
    const first = await postRegister(baseUrl, {
      name: 'Faculty One',
      email: 'faculty.one@college.edu',
      password: 'Password123!',
      role: 'faculty',
      institutionalId: 'FAC-101',
      department: 'Physics',
    });
    assert.equal(first.status, 201);

    const duplicate = await postRegister(baseUrl, {
      name: 'Faculty Duplicate',
      email: 'FACULTY.ONE@COLLEGE.EDU',
      password: 'Password123!',
      role: 'faculty',
      institutionalId: 'FAC-102',
      department: 'Physics',
    });
    const dupBody = await duplicate.json();
    assert.equal(duplicate.status, 409);
    assert.equal(dupBody.success, false);

    // Concurrent race condition test for another email
    const racePayload = {
      name: 'Race Faculty',
      email: 'race@college.edu',
      password: 'Password123!',
      role: 'faculty',
      institutionalId: 'FAC-999',
      department: 'Chemistry',
    };
    const [r1, r2] = await Promise.all([
      postRegister(baseUrl, racePayload),
      postRegister(baseUrl, racePayload),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);
  });

  it('prohibits public admin registration and legacy/invalid roles', async () => {
    const adminRes = await postRegister(baseUrl, {
      name: 'Attempted Admin',
      email: 'bad.admin@college.edu',
      password: 'Password123!',
      role: 'admin',
      institutionalId: 'ADM-001',
      department: 'Administration',
    });
    const adminBody = await adminRes.json();
    assert.equal(adminRes.status, 403);
    assert.equal(adminBody.success, false);

    for (const invalidRole of ['student', 'user', 'moderator']) {
      const res = await postRegister(baseUrl, {
        name: 'Invalid Role User',
        email: `${invalidRole}@college.edu`,
        password: 'Password123!',
        role: invalidRole,
        institutionalId: 'ID-001',
        department: 'General',
      });
      assert.equal(res.status, 400);
    }

    assert.equal(await User.countDocuments(), 0);
  });

  it('prevents client manipulation of approvalStatus and administrative fields', async () => {
    for (const override of [
      { approvalStatus: 'approved' },
      { reviewedBy: new mongoose.Types.ObjectId().toString() },
      { reviewedAt: new Date().toISOString() },
      { rejectionReason: 'Fake reason' },
    ]) {
      const res = await postRegister(baseUrl, {
        name: 'Sneaky User',
        email: 'sneaky@college.edu',
        password: 'Password123!',
        role: 'faculty',
        institutionalId: 'FAC-777',
        department: 'Mathematics',
        ...override,
      });
      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.success, false);
    }

    assert.equal(await User.countDocuments(), 0);
  });

  it('rejects missing, invalid, or unsafe fields including password byte-length bounds', async () => {
    // Missing clubName for club_head
    const missingClub = await postRegister(baseUrl, {
      name: 'Club Head',
      email: 'noclub@college.edu',
      password: 'Password123!',
      role: 'club_head',
      institutionalId: 'CLB-10',
      department: 'CSE',
    });
    assert.equal(missingClub.status, 400);

    // Missing institutionalId / department
    const missingDept = await postRegister(baseUrl, {
      name: 'Faculty User',
      email: 'nodept@college.edu',
      password: 'Password123!',
      role: 'faculty',
      institutionalId: 'FAC-10',
    });
    assert.equal(missingDept.status, 400);

    // Short password (< 8 chars)
    const shortPwd = await postRegister(baseUrl, {
      name: 'Faculty User',
      email: 'shortpwd@college.edu',
      password: 'short7!',
      role: 'faculty',
      institutionalId: 'FAC-11',
      department: 'ECE',
    });
    assert.equal(shortPwd.status, 400);

    // Password > 72 UTF-8 bytes (multi-byte characters: 19 * 4 = 76 bytes)
    const multiBytePwd = await postRegister(baseUrl, {
      name: 'Faculty User',
      email: 'longpwd@college.edu',
      password: '🔐'.repeat(19),
      role: 'faculty',
      institutionalId: 'FAC-12',
      department: 'ECE',
    });
    assert.equal(multiBytePwd.status, 400);

    // NoSQL operator injection object in email
    const nosqlPayload = await postRegister(baseUrl, {
      name: 'Faculty User',
      email: { $ne: '' },
      password: 'Password123!',
      role: 'faculty',
      institutionalId: 'FAC-13',
      department: 'ECE',
    });
    assert.equal(nosqlPayload.status, 400);

    assert.equal(await User.countDocuments(), 0);
  });
});
