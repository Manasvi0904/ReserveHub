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

const signToken = (user) =>
  jwt.sign(
    { sub: user._id.toString(), role: user.role },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

describe('Admin user approval management API (/api/admin/users)', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  let passwordHash;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run admin user tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await User.init();

    passwordHash = await bcrypt.hash('UserPass123!', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await User.deleteMany({});
    adminUser = await User.create({
      name: 'ReserveHub Admin',
      email: 'admin@college.edu',
      password: passwordHash,
      role: 'admin',
      approvalStatus: 'approved',
    });
    adminToken = signToken(adminUser);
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

  it('enforces admin-only authentication and authorization across all endpoints', async () => {
    const faculty = await User.create({
      name: 'Approved Faculty',
      email: 'faculty@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-100',
      department: 'CSE',
    });
    const clubHead = await User.create({
      name: 'Pending Club Head',
      email: 'club@college.edu',
      password: passwordHash,
      role: 'club_head',
      approvalStatus: 'pending',
      institutionalId: 'CLB-100',
      department: 'ECE',
      clubName: 'AI Club',
    });

    const facultyToken = signToken(faculty);
    const spoofedToken = jwt.sign(
      { sub: faculty._id.toString(), role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    // Unauthenticated
    assert.equal((await fetch(`${baseUrl}/api/admin/users`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/users/${clubHead._id}`)).status, 401);
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/users/${clubHead._id}/approve`, { method: 'PATCH' })).status,
      401,
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/users/${clubHead._id}/reject`, { method: 'PATCH' })).status,
      401,
    );

    // Non-admin and spoofed-role token
    for (const token of [facultyToken, spoofedToken]) {
      assert.equal(
        (await fetch(`${baseUrl}/api/admin/users`, { headers: { Authorization: `Bearer ${token}` } })).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/admin/users/${clubHead._id}/approve`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}` },
          })
        ).status,
        403,
      );
    }

    // Pending admin cannot access
    const pendingAdmin = await User.create({
      name: 'Pending Admin',
      email: 'pending.admin@college.edu',
      password: passwordHash,
      role: 'admin',
      approvalStatus: 'pending',
    });
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users`, {
          headers: { Authorization: `Bearer ${signToken(pendingAdmin)}` },
        })
      ).status,
      403,
    );
  });

  it('lists faculty and club_head users, filters by status/role, excludes admins and passwords', async () => {
    await User.create([
      {
        name: 'Pending Faculty',
        email: 'pf@college.edu',
        password: passwordHash,
        role: 'faculty',
        approvalStatus: 'pending',
        institutionalId: 'FAC-1',
        department: 'CSE',
      },
      {
        name: 'Approved Club Head',
        email: 'ac@college.edu',
        password: passwordHash,
        role: 'club_head',
        approvalStatus: 'approved',
        institutionalId: 'CLB-2',
        department: 'ECE',
        clubName: 'Robotics',
      },
      {
        name: 'Rejected Faculty',
        email: 'rf@college.edu',
        password: passwordHash,
        role: 'faculty',
        approvalStatus: 'rejected',
        institutionalId: 'FAC-3',
        department: 'Physics',
      },
    ]);

    const allRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const allBody = await allRes.json();

    assert.equal(allRes.status, 200);
    assert.equal(allBody.success, true);
    assert.equal(allBody.count, 3);
    assert.equal(allBody.users.some((u) => u.role === 'admin'), false);
    assert.equal(allBody.users.every((u) => u.password === undefined), true);

    const pendingRes = await fetch(`${baseUrl}/api/admin/users?approvalStatus=pending`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const pendingBody = await pendingRes.json();
    assert.equal(pendingRes.status, 200);
    assert.equal(pendingBody.count, 1);
    assert.equal(pendingBody.users[0].email, 'pf@college.edu');

    const clubRes = await fetch(`${baseUrl}/api/admin/users?role=club_head&approvalStatus=approved`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const clubBody = await clubRes.json();
    assert.equal(clubRes.status, 200);
    assert.equal(clubBody.count, 1);
    assert.equal(clubBody.users[0].clubName, 'Robotics');

    // Invalid and unexpected query parameters
    for (const qs of [
      '?approvalStatus=invalid',
      '?role=admin',
      '?role=student',
      '?unknown=1',
      '?approvalStatus=pending&approvalStatus=approved',
    ]) {
      const badRes = await fetch(`${baseUrl}/api/admin/users${qs}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(badRes.status, 400);
    }
  });

  it('retrieves individual user details and blocks admin accounts or invalid/missing IDs', async () => {
    const clubHead = await User.create({
      name: 'Rohan Mehta',
      email: 'rohan@college.edu',
      password: passwordHash,
      role: 'club_head',
      approvalStatus: 'pending',
      institutionalId: 'CLB-208',
      department: 'Electronics',
      clubName: 'Robotics Club',
    });

    const detailRes = await fetch(`${baseUrl}/api/admin/users/${clubHead._id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const detailBody = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailBody.user.id, clubHead._id.toString());
    assert.equal(detailBody.user.clubName, 'Robotics Club');
    assert.equal(detailBody.user.password, undefined);

    // Invalid ID
    const badIdRes = await fetch(`${baseUrl}/api/admin/users/not-an-objectid`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(badIdRes.status, 400);

    // Non-existent ID
    const missingId = new mongoose.Types.ObjectId().toString();
    const missingRes = await fetch(`${baseUrl}/api/admin/users/${missingId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(missingRes.status, 404);

    // Admin account cannot be inspected via approval endpoints
    const adminTargetRes = await fetch(`${baseUrl}/api/admin/users/${adminUser._id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminTargetRes.status, 403);
  });

  it('approves a pending user, records reviewer metadata, and enables subsequent login', async () => {
    const faculty = await User.create({
      name: 'Dr. Priya Nair',
      email: 'priya@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-1042',
      department: 'Computer Science',
    });

    // Reject login before approval
    const preLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'priya@college.edu', password: 'UserPass123!' }),
    });
    assert.equal(preLoginRes.status, 403);

    // Approve account
    const approveRes = await fetch(`${baseUrl}/api/admin/users/${faculty._id}/approve`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const approveBody = await approveRes.json();

    assert.equal(approveRes.status, 200);
    assert.equal(approveBody.success, true);
    assert.equal(approveBody.user.approvalStatus, 'approved');
    assert.equal(approveBody.user.reviewedBy, adminUser._id.toString());
    assert.equal(typeof approveBody.user.reviewedBy, 'string');
    assert.ok(!Number.isNaN(Date.parse(approveBody.user.reviewedAt)));
    assert.equal(approveBody.user.password, undefined);

    // Login succeeds after approval and /api/auth/me works
    const postLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'priya@college.edu', password: 'UserPass123!' }),
    });
    const postLoginBody = await postLoginRes.json();
    assert.equal(postLoginRes.status, 200);
    assert.equal(typeof postLoginBody.token, 'string');

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${postLoginBody.token}` },
    });
    assert.equal(meRes.status, 200);
  });

  it('rejects a pending user with or without rejectionReason and blocks login', async () => {
    const user1 = await User.create({
      name: 'Club Head One',
      email: 'club1@college.edu',
      password: passwordHash,
      role: 'club_head',
      approvalStatus: 'pending',
      institutionalId: 'CLB-1',
      department: 'CSE',
      clubName: 'Coding Club',
    });
    const user2 = await User.create({
      name: 'Faculty Two',
      email: 'faculty2@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-2',
      department: 'Math',
    });

    // Reject with reason
    const r1 = await fetch(`${baseUrl}/api/admin/users/${user1._id}/reject`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ rejectionReason: '  Invalid club ID provided  ' }),
    });
    const b1 = await r1.json();
    assert.equal(r1.status, 200);
    assert.equal(b1.user.approvalStatus, 'rejected');
    assert.equal(b1.user.reviewedBy, adminUser._id.toString());
    assert.equal(b1.user.rejectionReason, 'Invalid club ID provided');

    // Reject without reason (optional)
    const r2 = await fetch(`${baseUrl}/api/admin/users/${user2._id}/reject`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const b2 = await r2.json();
    assert.equal(r2.status, 200);
    assert.equal(b2.user.approvalStatus, 'rejected');
    assert.equal(b2.user.rejectionReason, undefined);

    // Login blocked for rejected account
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'club1@college.edu', password: 'UserPass123!' }),
    });
    assert.equal(loginRes.status, 403);
  });

  it('rejects unexpected request fields and invalid rejectionReason values with 400', async () => {
    const pending = await User.create({
      name: 'Validation Target',
      email: 'target@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-55',
      department: 'Civil',
    });

    // Unexpected body on approve
    const unexpectedApprove = await fetch(`${baseUrl}/api/admin/users/${pending._id}/approve`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(unexpectedApprove.status, 400);

    // Unexpected field or invalid rejectionReason on reject
    for (const payload of [
      { rejectionReason: 'Valid', approvalStatus: 'approved' },
      { extraField: 'nope' },
      { rejectionReason: '   ' },
      { rejectionReason: 12345 },
      { rejectionReason: 'R'.repeat(501) },
    ]) {
      const res = await fetch(`${baseUrl}/api/admin/users/${pending._id}/reject`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
    }

    const stillPending = await User.findById(pending._id).lean();
    assert.equal(stillPending.approvalStatus, 'pending');
  });

  it('returns 409 on repeated or invalid transitions and 403 on admin targets', async () => {
    const faculty = await User.create({
      name: 'Transition User',
      email: 'transition@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-77',
      department: 'EEE',
    });

    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${faculty._id}/approve`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      200,
    );

    // Repeated approve -> 409
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${faculty._id}/approve`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      409,
    );

    // Approved -> reject -> 409
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${faculty._id}/reject`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      409,
    );

    const clubHead = await User.create({
      name: 'Rejected Club Head',
      email: 'rejected.club@college.edu',
      password: passwordHash,
      role: 'club_head',
      approvalStatus: 'rejected',
      institutionalId: 'CLB-77',
      department: 'EEE',
      clubName: 'Power Club',
    });

    // Rejected -> approve -> 409
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${clubHead._id}/approve`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      409,
    );

    // Repeated reject -> 409
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${clubHead._id}/reject`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      409,
    );

    // Admin targets -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${adminUser._id}/approve`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${adminUser._id}/reject`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      403,
    );

    // Missing ID -> 404
    const missingId = new mongoose.Types.ObjectId().toString();
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/users/${missingId}/approve`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      404,
    );
  });

  it('prevents concurrent approve/reject race conflicts atomically (one 200, one 409)', async () => {
    const pending = await User.create({
      name: 'Concurrent Target',
      email: 'concurrent@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-888',
      department: 'IT',
    });

    const [approveRes, rejectRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/users/${pending._id}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      fetch(`${baseUrl}/api/admin/users/${pending._id}/reject`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rejectionReason: 'Concurrent test' }),
      }),
    ]);

    const statuses = [approveRes.status, rejectRes.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
  });
});
