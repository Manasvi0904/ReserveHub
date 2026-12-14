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
  { default: Booking },
  { default: Resource },
  { default: User },
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/Booking.js'),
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

const makeSlot = (dayOffset, hour) => {
  const start = new Date(Date.UTC(2026, 11, 20 + dayOffset, hour - 5, 30 - 0));
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return { startTime: start, endTime: end };
};

describe('Admin analytics API (/api/admin/analytics)', () => {
  let server;
  let baseUrl;
  let passwordHash;
  let adminUser;
  let adminToken;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run analytics tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);

    passwordHash = await bcrypt.hash('AnalyticsPass123!', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([Booking.deleteMany({}), Resource.deleteMany({}), User.deleteMany({})]);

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
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('rejects unauthenticated requests with 401 and non-admin users with 403', async () => {
    const noAuthRes = await fetch(`${baseUrl}/api/admin/analytics`);
    assert.equal(noAuthRes.status, 401);

    const invalidTokenRes = await fetch(`${baseUrl}/api/admin/analytics`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(invalidTokenRes.status, 401);

    const [facultyUser, clubHeadUser] = await User.create([
      {
        name: 'Faculty Viewer',
        email: 'faculty.viewer@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-101',
        department: 'Computer Science',
        approvalStatus: 'approved',
      },
      {
        name: 'Club Head Viewer',
        email: 'club.viewer@college.edu',
        password: passwordHash,
        role: 'club_head',
        institutionalId: 'CLB-102',
        department: 'Electronics',
        clubName: 'Robotics Club',
        approvalStatus: 'approved',
      },
    ]);

    for (const user of [facultyUser, clubHeadUser]) {
      const res = await fetch(`${baseUrl}/api/admin/analytics`, {
        headers: { Authorization: `Bearer ${signToken(user)}` },
      });
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.success, false);
    }
  });

  it('returns zero counts and empty topResources when database has no resources, bookings, or non-admin users', async () => {
    const res = await fetch(`${baseUrl}/api/admin/analytics`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.deepEqual(body, {
      success: true,
      analytics: {
        resources: {
          total: 0,
          active: 0,
          inactive: 0,
        },
        bookings: {
          total: 0,
          byStatus: {
            pending: 0,
            approved: 0,
            rejected: 0,
            cancelled: 0,
            completed: 0,
          },
        },
        users: {
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
        },
        topResources: [],
      },
    });
  });

  it('computes accurate resource, booking status, and non-admin user counts plus top 5 approved resources', async () => {
    const users = await User.create([
      {
        name: 'Second Admin',
        email: 'admin2@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
      },
      {
        name: 'Faculty One',
        email: 'fac1@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-201',
        department: 'CS',
        approvalStatus: 'approved',
      },
      {
        name: 'Faculty Two',
        email: 'fac2@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-202',
        department: 'IT',
        approvalStatus: 'pending',
      },
      {
        name: 'Club One',
        email: 'club1@college.edu',
        password: passwordHash,
        role: 'club_head',
        institutionalId: 'CLB-203',
        department: 'ECE',
        clubName: 'AI Club',
        approvalStatus: 'pending',
      },
      {
        name: 'Club Two',
        email: 'club2@college.edu',
        password: passwordHash,
        role: 'club_head',
        institutionalId: 'CLB-204',
        department: 'ME',
        clubName: 'Design Club',
        approvalStatus: 'rejected',
      },
    ]);

    const approvedUser1 = users[1];
    const approvedUser2 = users[2];

    const [
      auditorium,
      seminarHall,
      physicsLab,
      projector,
      conferenceRoom,
      studyRoom,
      inactiveRoom,
    ] = await Resource.create([
      { name: 'Auditorium', description: 'Main auditorium', category: 'auditorium', capacity: 200, isActive: true },
      { name: 'Seminar Hall', description: 'Department seminar hall', category: 'seminar-hall', capacity: 60, isActive: true },
      { name: 'Physics Lab', description: 'Physics laboratory', category: 'laboratory', capacity: 30, isActive: true },
      { name: 'Projector', description: 'Portable projector', category: 'equipment', capacity: 1, isActive: true },
      { name: 'Conference Room A', description: 'Boardroom', category: 'conference-room', capacity: 20, isActive: true },
      { name: 'Study Room B', description: 'Placement study room', category: 'study-room', capacity: 6, isActive: true },
      { name: 'Maintenance Room', description: 'Under repair', category: 'meeting-room', capacity: 5, isActive: false },
    ]);

    const bookingsToInsert = [
      // Auditorium: 4 approved
      { userId: approvedUser1._id, resourceId: auditorium._id, ...makeSlot(1, 9), purpose: 'Aud 1', status: 'approved' },
      { userId: approvedUser1._id, resourceId: auditorium._id, ...makeSlot(1, 10), purpose: 'Aud 2', status: 'approved' },
      { userId: approvedUser1._id, resourceId: auditorium._id, ...makeSlot(1, 11), purpose: 'Aud 3', status: 'approved' },
      { userId: approvedUser1._id, resourceId: auditorium._id, ...makeSlot(1, 12), purpose: 'Aud 4', status: 'approved' },

      // Seminar Hall: 3 approved + 2 pending + 1 cancelled (only approved counts toward ranking)
      { userId: approvedUser1._id, resourceId: seminarHall._id, ...makeSlot(2, 9), purpose: 'Sem 1', status: 'approved' },
      { userId: approvedUser1._id, resourceId: seminarHall._id, ...makeSlot(2, 10), purpose: 'Sem 2', status: 'approved' },
      { userId: approvedUser1._id, resourceId: seminarHall._id, ...makeSlot(2, 11), purpose: 'Sem 3', status: 'approved' },
      { userId: approvedUser2._id, resourceId: seminarHall._id, ...makeSlot(2, 12), purpose: 'Sem pending 1', status: 'pending' },
      { userId: approvedUser2._id, resourceId: seminarHall._id, ...makeSlot(2, 13), purpose: 'Sem pending 2', status: 'pending' },
      { userId: approvedUser1._id, resourceId: seminarHall._id, ...makeSlot(2, 14), purpose: 'Sem cancelled', status: 'cancelled' },

      // Physics Lab & Projector: 2 approved each (tie-break: Physics Lab < Projector)
      { userId: approvedUser1._id, resourceId: physicsLab._id, ...makeSlot(3, 9), purpose: 'Lab 1', status: 'approved' },
      { userId: approvedUser1._id, resourceId: physicsLab._id, ...makeSlot(3, 10), purpose: 'Lab 2', status: 'approved' },
      { userId: approvedUser1._id, resourceId: projector._id, ...makeSlot(3, 11), purpose: 'Proj 1', status: 'approved' },
      { userId: approvedUser1._id, resourceId: projector._id, ...makeSlot(3, 12), purpose: 'Proj 2', status: 'approved' },

      // Conference Room A & Study Room B: 1 approved each (Conference Room A ranks 5th, Study Room B stays 6th)
      { userId: approvedUser1._id, resourceId: conferenceRoom._id, ...makeSlot(4, 9), purpose: 'Conf 1', status: 'approved' },
      { userId: approvedUser1._id, resourceId: studyRoom._id, ...makeSlot(4, 10), purpose: 'Study 1', status: 'approved' },

      // Inactive room: high non-approved activity only (5 rejected/completed/pending -> must not rank above approved resources)
      { userId: approvedUser1._id, resourceId: inactiveRoom._id, ...makeSlot(5, 9), purpose: 'Rej 1', status: 'rejected' },
      { userId: approvedUser1._id, resourceId: inactiveRoom._id, ...makeSlot(5, 10), purpose: 'Rej 2', status: 'rejected' },
      { userId: approvedUser1._id, resourceId: inactiveRoom._id, ...makeSlot(5, 11), purpose: 'Comp 1', status: 'completed' },
    ];

    await Booking.create(bookingsToInsert);

    const res = await fetch(`${baseUrl}/api/admin/analytics`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.success, true);

    assert.deepEqual(body.analytics.resources, {
      total: 7,
      active: 6,
      inactive: 1,
    });

    assert.deepEqual(body.analytics.bookings, {
      total: 19,
      byStatus: {
        pending: 2,
        approved: 13,
        rejected: 2,
        cancelled: 1,
        completed: 1,
      },
    });

    assert.deepEqual(body.analytics.users, {
      total: 4,
      pending: 2,
      approved: 1,
      rejected: 1,
    });

    assert.equal(body.analytics.topResources.length, 5);
    assert.deepEqual(
      body.analytics.topResources.map((item) => ({
        resourceId: item.resourceId,
        name: item.name,
        category: item.category,
        capacity: item.capacity,
        isActive: item.isActive,
        approvedBookings: item.approvedBookings,
      })),
      [
        {
          resourceId: auditorium._id.toString(),
          name: 'Auditorium',
          category: 'auditorium',
          capacity: 200,
          isActive: true,
          approvedBookings: 4,
        },
        {
          resourceId: seminarHall._id.toString(),
          name: 'Seminar Hall',
          category: 'seminar-hall',
          capacity: 60,
          isActive: true,
          approvedBookings: 3,
        },
        {
          resourceId: physicsLab._id.toString(),
          name: 'Physics Lab',
          category: 'laboratory',
          capacity: 30,
          isActive: true,
          approvedBookings: 2,
        },
        {
          resourceId: projector._id.toString(),
          name: 'Projector',
          category: 'equipment',
          capacity: 1,
          isActive: true,
          approvedBookings: 2,
        },
        {
          resourceId: conferenceRoom._id.toString(),
          name: 'Conference Room A',
          category: 'conference-room',
          capacity: 20,
          isActive: true,
          approvedBookings: 1,
        },
      ],
    );
  });
});
