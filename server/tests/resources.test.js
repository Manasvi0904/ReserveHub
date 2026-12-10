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

const [
  { default: app },
  { default: connectDB },
  { default: Resource },
  { default: User },
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/Resource.js'),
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

describe('Resource management API (/api/resources)', () => {
  let server;
  let baseUrl;
  let passwordHash;
  let adminToken;
  let facultyToken;
  let clubHeadToken;
  let pendingFacultyToken;
  let rejectedClubToken;
  let activeLab;
  let activeStudyRoom;
  let inactiveMaintenanceRoom;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run resource tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init()]);

    passwordHash = await bcrypt.hash('UserPass123!', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([Resource.deleteMany({}), User.deleteMany({})]);

    const [adminUser, facultyUser, clubHeadUser, pendingUser, rejectedUser] =
      await User.create([
        {
          name: 'ReserveHub Admin',
          email: 'admin@college.edu',
          password: passwordHash,
          role: 'admin',
          approvalStatus: 'approved',
        },
        {
          name: 'Dr. Kavita Nair',
          email: 'kavita@college.edu',
          password: passwordHash,
          role: 'faculty',
          approvalStatus: 'approved',
          institutionalId: 'FAC-101',
          department: 'Computer Science',
        },
        {
          name: 'Arjun Mehta',
          email: 'arjun@college.edu',
          password: passwordHash,
          role: 'club_head',
          approvalStatus: 'approved',
          institutionalId: 'CLUB-202',
          department: 'Electronics',
          clubName: 'Robotics Club',
        },
        {
          name: 'Pending Faculty',
          email: 'pending@college.edu',
          password: passwordHash,
          role: 'faculty',
          approvalStatus: 'pending',
          institutionalId: 'FAC-102',
          department: 'Mathematics',
        },
        {
          name: 'Rejected Club Head',
          email: 'rejected@college.edu',
          password: passwordHash,
          role: 'club_head',
          approvalStatus: 'rejected',
          institutionalId: 'CLUB-203',
          department: 'Physics',
          clubName: 'Astronomy Club',
        },
      ]);

    adminToken = signToken(adminUser);
    facultyToken = signToken(facultyUser);
    clubHeadToken = signToken(clubHeadUser);
    pendingFacultyToken = signToken(pendingUser);
    rejectedClubToken = signToken(rejectedUser);

    [activeLab, activeStudyRoom, inactiveMaintenanceRoom] = await Resource.create([
      {
        name: 'Computer Lab 1',
        description: 'Computing lab with workstations and projector.',
        category: 'laboratory',
        capacity: 40,
        isActive: true,
      },
      {
        name: 'Quiet Study Room',
        description: 'Placement training study room for focused preparation.',
        category: 'study-room',
        capacity: 8,
        isActive: true,
      },
      {
        name: 'Maintenance Room',
        description: 'Temporarily disabled meeting room under maintenance.',
        category: 'meeting-room',
        capacity: 5,
        isActive: false,
      },
    ]);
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

  it('enforces authentication, approval status, and admin write RBAC across endpoints', async () => {
    const id = activeLab._id.toString();

    for (const reqSpec of [
      { method: 'GET', path: '/api/resources' },
      { method: 'GET', path: `/api/resources/${id}` },
      {
        method: 'POST',
        path: '/api/resources',
        body: {
          name: 'Seminar Hall B',
          description: 'Hall with audio system.',
          category: 'seminar-hall',
          capacity: 80,
        },
      },
      { method: 'PATCH', path: `/api/resources/${id}`, body: { capacity: 45 } },
      { method: 'PATCH', path: `/api/resources/${id}/status`, body: { isActive: false } },
    ]) {
      const unauthRes = await fetch(`${baseUrl}${reqSpec.path}`, {
        method: reqSpec.method,
        headers: reqSpec.body ? { 'Content-Type': 'application/json' } : undefined,
        body: reqSpec.body ? JSON.stringify(reqSpec.body) : undefined,
      });
      assert.equal(unauthRes.status, 401);
    }

    for (const token of [pendingFacultyToken, rejectedClubToken]) {
      const res = await fetch(`${baseUrl}/api/resources`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 403);
    }

    for (const token of [facultyToken, clubHeadToken]) {
      const postRes = await fetch(`${baseUrl}/api/resources`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Unauthorized Room',
          description: 'Should not be created',
          category: 'classroom',
          capacity: 30,
        }),
      });
      assert.equal(postRes.status, 403);

      const patchRes = await fetch(`${baseUrl}/api/resources/${id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ capacity: 50 }),
      });
      assert.equal(patchRes.status, 403);

      const statusRes = await fetch(`${baseUrl}/api/resources/${id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isActive: false }),
      });
      assert.equal(statusRes.status, 403);
    }
  });

  it('lists active resources for non-admins and both active and inactive resources for admins', async () => {
    for (const token of [facultyToken, clubHeadToken]) {
      const res = await fetch(`${baseUrl}/api/resources`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.count, 2);
      assert.equal(body.resources.every((item) => item.isActive === true), true);
      assert.equal(
        body.resources.some((item) => item.id === inactiveMaintenanceRoom._id.toString()),
        false,
      );
    }

    const adminAllRes = await fetch(`${baseUrl}/api/resources`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminAllRes.status, 200);
    const adminAllBody = await adminAllRes.json();
    assert.equal(adminAllBody.count, 3);

    const adminInactiveRes = await fetch(`${baseUrl}/api/resources?isActive=false`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminInactiveRes.status, 200);
    const adminInactiveBody = await adminInactiveRes.json();
    assert.equal(adminInactiveBody.count, 1);
    assert.equal(
      adminInactiveBody.resources[0].id,
      inactiveMaintenanceRoom._id.toString(),
    );

    const adminActiveCategoryRes = await fetch(
      `${baseUrl}/api/resources?category=study-room&isActive=true`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminActiveCategoryRes.status, 200);
    const adminActiveCategoryBody = await adminActiveCategoryRes.json();
    assert.equal(adminActiveCategoryBody.count, 1);
    assert.equal(adminActiveCategoryBody.resources[0].id, activeStudyRoom._id.toString());

    const facultyCategoryRes = await fetch(`${baseUrl}/api/resources?category=laboratory`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(facultyCategoryRes.status, 200);
    const facultyCategoryBody = await facultyCategoryRes.json();
    assert.equal(facultyCategoryBody.count, 1);
    assert.equal(facultyCategoryBody.resources[0].id, activeLab._id.toString());
  });

  it('rejects non-admin isActive filters with 403 and malformed/duplicate queries with 400', async () => {
    for (const token of [facultyToken, clubHeadToken]) {
      for (const query of ['?isActive=true', '?isActive=false']) {
        const res = await fetch(`${baseUrl}/api/resources${query}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(res.status, 403);
      }
    }

    for (const badQuery of [
      '?isActive=yes',
      '?category=invalid-category',
      '?category=',
      '?category=laboratory&category=study-room',
      '?isActive=true&isActive=false',
      '?category[]=laboratory',
      '?category[$ne]=laboratory',
      '?unknown=value',
    ]) {
      const res = await fetch(`${baseUrl}/api/resources${badQuery}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 400, `Expected 400 for query ${badQuery}`);
    }
  });

  it('returns active details to non-admins, hides inactive details as 404, and exposes all to admins', async () => {
    const activeId = activeLab._id.toString();
    const inactiveId = inactiveMaintenanceRoom._id.toString();
    const missingId = new mongoose.Types.ObjectId().toString();

    for (const token of [facultyToken, clubHeadToken]) {
      const okRes = await fetch(`${baseUrl}/api/resources/${activeId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(okRes.status, 200);
      const okBody = await okRes.json();
      assert.equal(okBody.resource.id, activeId);
      assert.equal(okBody.resource.name, 'Computer Lab 1');

      const hiddenRes = await fetch(`${baseUrl}/api/resources/${inactiveId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(hiddenRes.status, 404);
    }

    const adminInactiveRes = await fetch(`${baseUrl}/api/resources/${inactiveId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminInactiveRes.status, 200);
    const adminInactiveBody = await adminInactiveRes.json();
    assert.equal(adminInactiveBody.resource.id, inactiveId);
    assert.equal(adminInactiveBody.resource.isActive, false);

    const invalidIdRes = await fetch(`${baseUrl}/api/resources/not-a-valid-id`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(invalidIdRes.status, 400);

    const missingIdRes = await fetch(`${baseUrl}/api/resources/${missingId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(missingIdRes.status, 404);
  });

  it('creates resources for admins with trimming, duplicate names allowed, and strict validation', async () => {
    const createRes = await fetch(`${baseUrl}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: '  Computer Lab 1  ',
        description: '  Secondary wing computing laboratory.  ',
        category: 'laboratory',
        capacity: 35,
      }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.equal(createBody.success, true);
    assert.equal(createBody.resource.name, 'Computer Lab 1');
    assert.equal(createBody.resource.description, 'Secondary wing computing laboratory.');
    assert.equal(createBody.resource.isActive, true);
    assert.equal(createBody.resource.capacity, 35);

    const inactiveCreateRes = await fetch(`${baseUrl}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Auditorium Annex',
        description: 'Preparing seating setup.',
        category: 'auditorium',
        capacity: 120,
        isActive: false,
      }),
    });
    assert.equal(inactiveCreateRes.status, 201);
    const inactiveCreateBody = await inactiveCreateRes.json();
    assert.equal(inactiveCreateBody.resource.isActive, false);

    for (const invalidPayload of [
      {},
      { name: 'A', description: 'Too short name', category: 'other', capacity: 5 },
      { name: 'Valid Name', description: '   ', category: 'other', capacity: 5 },
      { name: 'Valid Name', description: 'Valid', category: 'sports-ground', capacity: 5 },
      { name: 'Valid Name', description: 'Valid', category: 'other', capacity: 0 },
      { name: 'Valid Name', description: 'Valid', category: 'other', capacity: 2.5 },
      { name: 'Valid Name', description: 'Valid', category: 'other', capacity: '10' },
      {
        name: 'Valid Name',
        description: 'Valid',
        category: 'other',
        capacity: 10,
        isActive: 'true',
      },
      {
        name: 'Valid Name',
        description: 'Valid',
        category: 'other',
        capacity: 10,
        extraField: 'not-allowed',
      },
    ]) {
      const badRes = await fetch(`${baseUrl}/api/resources`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(invalidPayload),
      });
      assert.equal(badRes.status, 400);
    }
  });

  it('updates resource details atomically with schema validation and strict field allowlisting', async () => {
    const id = activeLab._id.toString();
    const missingId = new mongoose.Types.ObjectId().toString();

    const updateRes = await fetch(`${baseUrl}/api/resources/${id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: '  Computer Lab 1 - Renovated  ',
        capacity: 48,
      }),
    });
    assert.equal(updateRes.status, 200);
    const updateBody = await updateRes.json();
    assert.equal(updateBody.resource.name, 'Computer Lab 1 - Renovated');
    assert.equal(updateBody.resource.capacity, 48);
    assert.equal(updateBody.resource.category, 'laboratory');

    for (const badBody of [
      {},
      { isActive: false },
      { capacity: -5 },
      { capacity: 12.5 },
      { capacity: '48' },
      { category: 'bad-category' },
      { unexpectedField: 'value' },
    ]) {
      const res = await fetch(`${baseUrl}/api/resources/${id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(badBody),
      });
      assert.equal(res.status, 400);
    }

    const missingRes = await fetch(`${baseUrl}/api/resources/${missingId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ capacity: 15 }),
    });
    assert.equal(missingRes.status, 404);
  });

  it('activates and deactivates resources idempotently and enforces visibility changes', async () => {
    const id = activeLab._id.toString();
    const missingId = new mongoose.Types.ObjectId().toString();

    const deactivateRes = await fetch(`${baseUrl}/api/resources/${id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactivateRes.status, 200);
    const deactivateBody = await deactivateRes.json();
    assert.equal(deactivateBody.resource.isActive, false);

    // Redundant deactivation remains idempotent (200)
    const redundantDeactivateRes = await fetch(`${baseUrl}/api/resources/${id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(redundantDeactivateRes.status, 200);
    const redundantDeactivateBody = await redundantDeactivateRes.json();
    assert.equal(redundantDeactivateBody.resource.isActive, false);

    // Non-admin now gets 404 on detail and exclusion from list
    const facultyDetailAfterDeactivate = await fetch(`${baseUrl}/api/resources/${id}`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(facultyDetailAfterDeactivate.status, 404);

    // Reactivate
    const activateRes = await fetch(`${baseUrl}/api/resources/${id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: true }),
    });
    assert.equal(activateRes.status, 200);

    // Redundant activation remains idempotent (200)
    const redundantActivateRes = await fetch(`${baseUrl}/api/resources/${id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: true }),
    });
    assert.equal(redundantActivateRes.status, 200);

    const facultyDetailAfterActivate = await fetch(`${baseUrl}/api/resources/${id}`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(facultyDetailAfterActivate.status, 200);

    for (const badBody of [{}, { isActive: 'false' }, { isActive: 1 }, { isActive: false, extra: 1 }]) {
      const res = await fetch(`${baseUrl}/api/resources/${id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(badBody),
      });
      assert.equal(res.status, 400);
    }

    const missingRes = await fetch(`${baseUrl}/api/resources/${missingId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(missingRes.status, 404);
  });

  it('preserves database integrity after failed or unauthorized requests', async () => {
    const labId = activeLab._id.toString();
    const initialCount = await Resource.countDocuments();
    assert.equal(initialCount, 3);

    await fetch(`${baseUrl}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Rogue Lab',
        description: 'Should never persist',
        category: 'laboratory',
        capacity: 20,
      }),
    });

    await fetch(`${baseUrl}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Invalid Lab',
        description: 'Bad capacity',
        category: 'laboratory',
        capacity: 1.5,
      }),
    });

    await fetch(`${baseUrl}/api/resources/${labId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${clubHeadToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Hijacked Name', capacity: 999 }),
    });

    await fetch(`${baseUrl}/api/resources/${labId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: false }),
    });

    const finalCount = await Resource.countDocuments();
    assert.equal(finalCount, 3);

    const persistedLab = await Resource.findById(labId).lean();
    assert.equal(persistedLab.name, 'Computer Lab 1');
    assert.equal(persistedLab.capacity, 40);
    assert.equal(persistedLab.isActive, true);
  });
});
