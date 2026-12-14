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
  { getIstDateString },
  { backfillLegacyBookingSlotStarts },
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/Booking.js'),
  import('../models/Resource.js'),
  import('../models/User.js'),
  import('../utils/slotTime.js'),
  import('../services/bookingService.js'),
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

const pad2 = (value) => String(value).padStart(2, '0');

const futureIstDate = (daysAhead = 5) =>
  getIstDateString(new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000));

const pastIstDate = (daysBack = 3) =>
  getIstDateString(new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000));

const buildIstSlot = (dateStr, startHour) => ({
  startTime: `${dateStr}T${pad2(startHour)}:00:00+05:30`,
  endTime: `${dateStr}T${pad2(startHour + 1)}:00:00+05:30`,
});

describe('Booking management API (/api/bookings & /api/resources/:id/availability)', () => {
  let server;
  let baseUrl;
  let passwordHash;
  let adminUser;
  let facultyUser;
  let clubHeadUser;
  let adminToken;
  let facultyToken;
  let clubHeadToken;
  let pendingUserToken;
  let activeLab;
  let inactiveRoom;
  let targetDate;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run booking tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);

    passwordHash = await bcrypt.hash('UserPass123!', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([
      Booking.deleteMany({}),
      Resource.deleteMany({}),
      User.deleteMany({}),
    ]);

    targetDate = futureIstDate(5);

    const pendingUser = await User.create({
      name: 'Pending Faculty',
      email: 'pending.fac@college.edu',
      password: passwordHash,
      role: 'faculty',
      approvalStatus: 'pending',
      institutionalId: 'FAC-309',
      department: 'Civil',
    });

    [adminUser, facultyUser, clubHeadUser] = await User.create([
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
        institutionalId: 'CLB-202',
        department: 'Electronics',
        clubName: 'Robotics Club',
      },
    ]);

    adminToken = signToken(adminUser);
    facultyToken = signToken(facultyUser);
    clubHeadToken = signToken(clubHeadUser);
    pendingUserToken = signToken(pendingUser);

    [activeLab, inactiveRoom] = await Resource.create([
      {
        name: 'Computer Lab 1',
        description: 'Computing laboratory for training and workshops.',
        category: 'laboratory',
        capacity: 40,
        isActive: true,
      },
      {
        name: 'Maintenance Room',
        description: 'Temporarily closed for repairs.',
        category: 'meeting-room',
        capacity: 8,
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

  it('enforces authentication and role-based access controls across booking endpoints', async () => {
    const slot = buildIstSlot(targetDate, 10);
    const labId = activeLab._id.toString();

    const booking = await Booking.create({
      userId: facultyUser._id,
      resourceId: activeLab._id,
      startTime: new Date(slot.startTime),
      endTime: new Date(slot.endTime),
      purpose: 'Faculty lab test',
    });
    const bookingId = booking._id.toString();

    for (const reqSpec of [
      { method: 'GET', path: `/api/resources/${labId}/availability?date=${targetDate}` },
      { method: 'POST', path: '/api/bookings', body: { resourceId: labId, ...slot, purpose: 'Test' } },
      { method: 'GET', path: '/api/bookings/my' },
      { method: 'GET', path: '/api/bookings' },
      { method: 'GET', path: `/api/bookings/${bookingId}` },
      { method: 'PATCH', path: `/api/bookings/${bookingId}/approve` },
      { method: 'PATCH', path: `/api/bookings/${bookingId}/reject` },
      { method: 'PATCH', path: `/api/bookings/${bookingId}/cancel` },
    ]) {
      const unauthRes = await fetch(`${baseUrl}${reqSpec.path}`, {
        method: reqSpec.method,
        headers: reqSpec.body ? { 'Content-Type': 'application/json' } : undefined,
        body: reqSpec.body ? JSON.stringify(reqSpec.body) : undefined,
      });
      assert.equal(unauthRes.status, 401);
    }

    const pendingRes = await fetch(`${baseUrl}/api/bookings/my`, {
      headers: { Authorization: `Bearer ${pendingUserToken}` },
    });
    assert.equal(pendingRes.status, 403);

    // Admin cannot create bookings
    const adminCreateRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        ...slot,
        purpose: 'Admin request should be denied',
      }),
    });
    assert.equal(adminCreateRes.status, 403);

    // Non-admins cannot list all bookings or approve/reject
    for (const token of [facultyToken, clubHeadToken]) {
      const allRes = await fetch(`${baseUrl}/api/bookings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(allRes.status, 403);

      const approveRes = await fetch(`${baseUrl}/api/bookings/${bookingId}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(approveRes.status, 403);

      const rejectRes = await fetch(`${baseUrl}/api/bookings/${bookingId}/reject`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(rejectRes.status, 403);
    }
  });

  it('returns 12 IST slots for availability, ignoring pending bookings and blocking approved slots', async () => {
    const labId = activeLab._id.toString();
    const inactiveId = inactiveRoom._id.toString();
    const pendingSlot = buildIstSlot(targetDate, 9);
    const approvedSlot = buildIstSlot(targetDate, 11);

    await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        startTime: new Date(pendingSlot.startTime),
        endTime: new Date(pendingSlot.endTime),
        purpose: 'Pending does not block',
        status: 'pending',
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        startTime: new Date(approvedSlot.startTime),
        endTime: new Date(approvedSlot.endTime),
        purpose: 'Approved blocks slot',
        status: 'approved',
      },
    ]);

    const res = await fetch(
      `${baseUrl}/api/resources/${labId}/availability?date=${targetDate}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.timezone, 'Asia/Kolkata');
    assert.equal(body.slots.length, 12);
    assert.equal(body.slots[0].startHour, 8);
    assert.equal(body.slots[11].endHour, 20);

    const slot9 = body.slots.find((s) => s.startHour === 9);
    const slot11 = body.slots.find((s) => s.startHour === 11);
    assert.equal(slot9.isAvailable, true);
    assert.equal(slot11.isAvailable, false);

    // Inactive resource: 404 for non-admin, 400 for admin
    const nonAdminInactiveRes = await fetch(
      `${baseUrl}/api/resources/${inactiveId}/availability?date=${targetDate}`,
      { headers: { Authorization: `Bearer ${clubHeadToken}` } },
    );
    assert.equal(nonAdminInactiveRes.status, 404);

    const adminInactiveRes = await fetch(
      `${baseUrl}/api/resources/${inactiveId}/availability?date=${targetDate}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminInactiveRes.status, 400);

    // Past date, impossible dates, duplicate/unexpected query params -> 400
    for (const badQuery of [
      '',
      `?date=${pastIstDate(2)}`,
      '?date=2026-02-29',
      '?date=2026-02-30',
      '?date=2026-04-31',
      '?date=20-12-2026',
      `?date=${targetDate}&date=${targetDate}`,
      `?date=${targetDate}&extra=1`,
    ]) {
      const badRes = await fetch(
        `${baseUrl}/api/resources/${labId}/availability${badQuery}`,
        { headers: { Authorization: `Bearer ${facultyToken}` } },
      );
      assert.equal(badRes.status, 400, `Expected 400 for availability query ${badQuery}`);
    }
  });

  it('creates pending bookings for faculty/club_head, allows multi-user pending, and rejects invalid/conflicting requests', async () => {
    const labId = activeLab._id.toString();
    const slot = buildIstSlot(targetDate, 10);

    // Faculty submits pending request
    const facRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        ...slot,
        purpose: '  Department Coding Test  ',
      }),
    });
    assert.equal(facRes.status, 201);
    const facBody = await facRes.json();
    assert.equal(facBody.booking.status, 'pending');
    assert.equal(facBody.booking.purpose, 'Department Coding Test');
    assert.equal(facBody.booking.user.password, undefined);

    // Same user duplicate pending request for same slot -> 409
    const dupUserRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        ...slot,
        purpose: 'Duplicate attempt',
      }),
    });
    assert.equal(dupUserRes.status, 409);

    // Another user (club_head) CAN submit pending request for the same open slot -> 201
    const clubRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clubHeadToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        ...slot,
        purpose: 'Robotics Club Meetup',
      }),
    });
    assert.equal(clubRes.status, 201);

    // Inactive resource -> 404
    const inactiveRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: inactiveRoom._id.toString(),
        ...slot,
        purpose: 'Inactive room booking',
      }),
    });
    assert.equal(inactiveRes.status, 404);

    // Validation edge cases -> 400
    const pastSlot = buildIstSlot(pastIstDate(2), 10);
    for (const badBody of [
      { resourceId: labId, ...pastSlot, purpose: 'Past slot' },
      {
        resourceId: labId,
        startTime: `${targetDate}T09:15:00+05:30`,
        endTime: `${targetDate}T10:15:00+05:30`,
        purpose: 'Misaligned hour',
      },
      {
        resourceId: labId,
        startTime: `${targetDate}T09:00:00+05:30`,
        endTime: `${targetDate}T10:30:00+05:30`,
        purpose: 'Non-integer hour duration',
      },
      {
        resourceId: labId,
        startTime: `${targetDate}T19:00:00+05:30`,
        endTime: `${targetDate}T21:00:00+05:30`,
        purpose: 'Exceeds 20:00 IST operating hours',
      },
      {
        resourceId: labId,
        ...buildIstSlot(targetDate, 7),
        purpose: 'Before 08:00 IST operating hours',
      },
      {
        resourceId: labId,
        ...buildIstSlot(targetDate, 20),
        purpose: 'After 20:00 IST operating hours',
      },
      {
        resourceId: labId,
        startTime: '2026-02-30T09:00:00+05:30',
        endTime: '2026-02-30T10:00:00+05:30',
        purpose: 'Impossible calendar date',
      },
      {
        resourceId: labId,
        ...buildIstSlot(targetDate, 14),
        purpose: '   ',
      },
      {
        resourceId: labId,
        ...buildIstSlot(targetDate, 14),
        purpose: 'Bypass status',
        status: 'approved',
      },
    ]) {
      const badRes = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${facultyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(badBody),
      });
      assert.equal(badRes.status, 400);
    }
  });

  it('prevents concurrent duplicate pending submissions from the same user (one 201, one 409, one pending in DB)', async () => {
    const labId = activeLab._id.toString();
    const slot = buildIstSlot(targetDate, 11);

    const [res1, res2] = await Promise.all([
      fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${facultyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          resourceId: labId,
          ...slot,
          purpose: 'Concurrent duplicate pending 1',
        }),
      }),
      fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${facultyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          resourceId: labId,
          ...slot,
          purpose: 'Concurrent duplicate pending 2',
        }),
      }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const pendingCount = await Booking.countDocuments({
      userId: facultyUser._id,
      resourceId: activeLab._id,
      startTime: new Date(slot.startTime),
      status: 'pending',
    });
    assert.equal(pendingCount, 1);

    // Different user can still submit pending for the same slot
    const otherUserRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clubHeadToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        ...slot,
        purpose: 'Different user pending allowed',
      }),
    });
    assert.equal(otherUserRes.status, 201);
  });

  it('lists own bookings, admin-filtered all bookings, and enforces detail ownership without leaking passwords', async () => {
    const slot1 = buildIstSlot(targetDate, 9);
    const slot2 = buildIstSlot(targetDate, 12);

    const [b1, b2] = await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        startTime: new Date(slot1.startTime),
        endTime: new Date(slot1.endTime),
        purpose: 'Faculty Workshop',
        status: 'pending',
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        startTime: new Date(slot2.startTime),
        endTime: new Date(slot2.endTime),
        purpose: 'Club Orientation',
        status: 'approved',
      },
    ]);

    const myRes = await fetch(`${baseUrl}/api/bookings/my`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(myRes.status, 200);
    const myBody = await myRes.json();
    assert.equal(myBody.count, 1);
    assert.equal(myBody.bookings[0].id, b1._id.toString());
    assert.equal(myBody.bookings[0].user.password, undefined);

    const adminAllRes = await fetch(
      `${baseUrl}/api/bookings?status=approved&userId=${clubHeadUser._id.toString()}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminAllRes.status, 200);
    const adminAllBody = await adminAllRes.json();
    assert.equal(adminAllBody.count, 1);
    assert.equal(adminAllBody.bookings[0].id, b2._id.toString());
    assert.equal(adminAllBody.bookings[0].user.password, undefined);

    // Owner and admin can view :id; other user gets 403
    const otherUserRes = await fetch(`${baseUrl}/api/bookings/${b2._id.toString()}`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(otherUserRes.status, 403);

    const adminDetailRes = await fetch(`${baseUrl}/api/bookings/${b1._id.toString()}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminDetailRes.status, 200);
  });

  it('prevents concurrent conflicting approvals atomically (one 200, one 409, one approved in DB)', async () => {
    const slot = buildIstSlot(targetDate, 15);
    const [b1, b2] = await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        startTime: new Date(slot.startTime),
        endTime: new Date(slot.endTime),
        purpose: 'Faculty Concurrent Slot',
        status: 'pending',
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        startTime: new Date(slot.startTime),
        endTime: new Date(slot.endTime),
        purpose: 'Club Concurrent Slot',
        status: 'pending',
      },
    ]);

    const [res1, res2] = await Promise.all([
      fetch(`${baseUrl}/api/bookings/${b1._id.toString()}/approve`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Concurrent approve 1' }),
      }),
      fetch(`${baseUrl}/api/bookings/${b2._id.toString()}/approve`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Concurrent approve 2' }),
      }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const approvedCount = await Booking.countDocuments({
      resourceId: activeLab._id,
      startTime: new Date(slot.startTime),
      status: 'approved',
    });
    assert.equal(approvedCount, 1);

    // Subsequent POST to already-approved slot returns 409
    const postConflictRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: activeLab._id.toString(),
        ...slot,
        purpose: 'Should fail on approved slot',
      }),
    });
    assert.equal(postConflictRes.status, 409);
  });

  it('handles reject, invalid status transitions, inactive-resource approval guard, and past-slot approval guard', async () => {
    const slot = buildIstSlot(targetDate, 16);
    const pastSlot = buildIstSlot(pastIstDate(2), 12);

    const [pendingForInactive, pendingPast, pendingToReject] = await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: inactiveRoom._id,
        startTime: new Date(slot.startTime),
        endTime: new Date(slot.endTime),
        purpose: 'Submitted before room deactivated',
        status: 'pending',
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        startTime: new Date(pastSlot.startTime),
        endTime: new Date(pastSlot.endTime),
        purpose: 'Expired pending request',
        status: 'pending',
      },
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        startTime: new Date(buildIstSlot(targetDate, 17).startTime),
        endTime: new Date(buildIstSlot(targetDate, 17).endTime),
        purpose: 'To be rejected',
        status: 'pending',
      },
    ]);

    // Approving inactive resource booking -> 409; rejecting it -> 200
    const approveInactiveRes = await fetch(
      `${baseUrl}/api/bookings/${pendingForInactive._id.toString()}/approve`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.equal(approveInactiveRes.status, 409);

    // Approving past slot -> 400
    const approvePastRes = await fetch(
      `${baseUrl}/api/bookings/${pendingPast._id.toString()}/approve`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.equal(approvePastRes.status, 400);

    // Reject with adminNote -> 200
    const rejectRes = await fetch(
      `${baseUrl}/api/bookings/${pendingToReject._id.toString()}/reject`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Lab scheduled for exam maintenance' }),
      },
    );
    assert.equal(rejectRes.status, 200);
    const rejectBody = await rejectRes.json();
    assert.equal(rejectBody.booking.status, 'rejected');
    assert.equal(rejectBody.booking.adminNote, 'Lab scheduled for exam maintenance');
    assert.equal(rejectBody.booking.reviewedBy, adminUser._id.toString());

    // Repeated reject or approve after reject -> 409
    const reRejectRes = await fetch(
      `${baseUrl}/api/bookings/${pendingToReject._id.toString()}/reject`,
      { method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(reRejectRes.status, 409);

    const approveRejectedRes = await fetch(
      `${baseUrl}/api/bookings/${pendingToReject._id.toString()}/approve`,
      { method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(approveRejectedRes.status, 409);
  });

  it('enforces owner-only cancellation on future pending/approved bookings and frees availability slots', async () => {
    const slot = buildIstSlot(targetDate, 13);
    const pastSlot = buildIstSlot(pastIstDate(2), 14);

    const [approvedFuture, pendingFuture, approvedPast, rejectedBooking] =
      await Booking.create([
        {
          userId: facultyUser._id,
          resourceId: activeLab._id,
          startTime: new Date(slot.startTime),
          endTime: new Date(slot.endTime),
          purpose: 'Approved session to cancel',
          status: 'approved',
        },
        {
          userId: clubHeadUser._id,
          resourceId: activeLab._id,
          startTime: new Date(slot.startTime),
          endTime: new Date(slot.endTime),
          purpose: 'Waiting club request',
          status: 'pending',
        },
        {
          userId: facultyUser._id,
          resourceId: activeLab._id,
          startTime: new Date(pastSlot.startTime),
          endTime: new Date(pastSlot.endTime),
          purpose: 'Past approved session',
          status: 'approved',
        },
        {
          userId: facultyUser._id,
          resourceId: activeLab._id,
          startTime: new Date(buildIstSlot(targetDate, 18).startTime),
          endTime: new Date(buildIstSlot(targetDate, 18).endTime),
          purpose: 'Already rejected session',
          status: 'rejected',
        },
      ]);

    // Admin or another user cannot cancel someone else's booking -> 403
    for (const token of [adminToken, clubHeadToken]) {
      const forbidRes = await fetch(
        `${baseUrl}/api/bookings/${approvedFuture._id.toString()}/cancel`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      assert.equal(forbidRes.status, 403);
    }

    // Unexpected body on cancel -> 400
    const badBodyRes = await fetch(
      `${baseUrl}/api/bookings/${approvedFuture._id.toString()}/cancel`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${facultyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'cancelled' }),
      },
    );
    assert.equal(badBodyRes.status, 400);

    // Owner cancels approved booking -> 200, slot becomes available & pending request can be approved
    const cancelRes = await fetch(
      `${baseUrl}/api/bookings/${approvedFuture._id.toString()}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${facultyToken}` },
      },
    );
    assert.equal(cancelRes.status, 200);
    const cancelBody = await cancelRes.json();
    assert.equal(cancelBody.booking.status, 'cancelled');

    const availAfterCancel = await fetch(
      `${baseUrl}/api/resources/${activeLab._id.toString()}/availability?date=${targetDate}`,
      { headers: { Authorization: `Bearer ${clubHeadToken}` } },
    );
    const availBody = await availAfterCancel.json();
    assert.equal(availBody.slots.find((s) => s.startHour === 13).isAvailable, true);

    const approveAfterCancelRes = await fetch(
      `${baseUrl}/api/bookings/${pendingFuture._id.toString()}/approve`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.equal(approveAfterCancelRes.status, 200);

    // Cancelling past slot -> 400; cancelling rejected/cancelled -> 409
    const cancelPastRes = await fetch(
      `${baseUrl}/api/bookings/${approvedPast._id.toString()}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${facultyToken}` },
      },
    );
    assert.equal(cancelPastRes.status, 400);

    const cancelRejectedRes = await fetch(
      `${baseUrl}/api/bookings/${rejectedBooking._id.toString()}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${facultyToken}` },
      },
    );
    assert.equal(cancelRejectedRes.status, 409);

    const reCancelRes = await fetch(
      `${baseUrl}/api/bookings/${approvedFuture._id.toString()}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${facultyToken}` },
      },
    );
    assert.equal(reCancelRes.status, 409);
  });

  it('supports consecutive multi-hour bookings, prevents partial overlap conflicts, and releases all slots on cancel', async () => {
    const multiDate = futureIstDate(10);
    const labId = activeLab._id.toString();

    // Faculty submits 3-hour booking (09:00-12:00 IST) -> 201
    const facultyRangeRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${multiDate}T09:00:00+05:30`,
        endTime: `${multiDate}T12:00:00+05:30`,
        purpose: 'Three-hour Practical Workshop',
      }),
    });
    assert.equal(facultyRangeRes.status, 201);
    const facultyRangeBody = await facultyRangeRes.json();
    assert.equal(facultyRangeBody.booking.status, 'pending');

    // Same faculty cannot submit overlapping pending request (10:00-11:00 IST) -> 409
    const sameUserOverlapRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${multiDate}T10:00:00+05:30`,
        endTime: `${multiDate}T11:00:00+05:30`,
        purpose: 'Overlapping pending test',
      }),
    });
    assert.equal(sameUserOverlapRes.status, 409);

    // Club head submits overlapping 2-hour pending request (10:00-12:00 IST) -> 201
    const clubRangeRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clubHeadToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${multiDate}T10:00:00+05:30`,
        endTime: `${multiDate}T12:00:00+05:30`,
        purpose: 'Club Hackathon Prep',
      }),
    });
    assert.equal(clubRangeRes.status, 201);
    const clubRangeBody = await clubRangeRes.json();

    // Concurrent approval of partially overlapping multi-hour bookings -> one 200, one 409
    const [approveRes1, approveRes2] = await Promise.all([
      fetch(`${baseUrl}/api/bookings/${facultyRangeBody.booking.id}/approve`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Approved 3-hour workshop' }),
      }),
      fetch(`${baseUrl}/api/bookings/${clubRangeBody.booking.id}/approve`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Concurrent 2-hour approval' }),
      }),
    ]);
    assert.deepEqual([approveRes1.status, approveRes2.status].sort((a, b) => a - b), [200, 409]);

    const approvedBookingId =
      approveRes1.status === 200 ? facultyRangeBody.booking.id : clubRangeBody.booking.id;
    const approvedStartHour = approveRes1.status === 200 ? 9 : 10;

    // All covered slots are unavailable, adjacent 12:00 slot stays open
    const availRes = await fetch(
      `${baseUrl}/api/resources/${labId}/availability?date=${multiDate}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(availRes.status, 200);
    const availBody = await availRes.json();
    for (let hour = approvedStartHour; hour < 12; hour += 1) {
      assert.equal(availBody.slots.find((s) => s.startHour === hour).isAvailable, false);
    }
    assert.equal(availBody.slots.find((s) => s.startHour === 12).isAvailable, true);

    // Overlapping future booking attempt (11:00-13:00 IST) -> 409
    const overlapPostRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${multiDate}T11:00:00+05:30`,
        endTime: `${multiDate}T13:00:00+05:30`,
        purpose: 'Should fail on partially approved range',
      }),
    });
    assert.equal(overlapPostRes.status, 409);

    // Cancelling the approved multi-hour booking frees all covered slots
    const cancelToken = approveRes1.status === 200 ? facultyToken : clubHeadToken;
    const cancelMultiRes = await fetch(
      `${baseUrl}/api/bookings/${approvedBookingId}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${cancelToken}` },
      },
    );
    assert.equal(cancelMultiRes.status, 200);

    const availAfterCancelRes = await fetch(
      `${baseUrl}/api/resources/${labId}/availability?date=${multiDate}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    const availAfterCancelBody = await availAfterCancelRes.json();
    for (let hour = 9; hour < 12; hour += 1) {
      assert.equal(
        availAfterCancelBody.slots.find((s) => s.startHour === hour).isAvailable,
        true,
      );
    }

    // Admin can reject a multi-hour booking
    const rejectableRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clubHeadToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${multiDate}T14:00:00+05:30`,
        endTime: `${multiDate}T16:00:00+05:30`,
        purpose: 'Two-hour Coding Meetup',
      }),
    });
    assert.equal(rejectableRes.status, 201);
    const rejectableBody = await rejectableRes.json();

    const rejectRes = await fetch(
      `${baseUrl}/api/bookings/${rejectableBody.booking.id}/reject`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Scheduled maintenance window' }),
      },
    );
    assert.equal(rejectRes.status, 200);
    const rejectBody = await rejectRes.json();
    assert.equal(rejectBody.booking.status, 'rejected');
  });

  it('maintains backward compatibility with legacy single-hour bookings missing slotStarts', async () => {
    const legacyDate = futureIstDate(12);
    const labId = activeLab._id.toString();
    const approvedSlot = buildIstSlot(legacyDate, 10);
    const pendingSlot = buildIstSlot(legacyDate, 14);
    const now = new Date();

    const insertResult = await Booking.collection.insertMany([
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        startTime: new Date(approvedSlot.startTime),
        endTime: new Date(approvedSlot.endTime),
        purpose: 'Legacy Approved Session',
        status: 'approved',
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        startTime: new Date(pendingSlot.startTime),
        endTime: new Date(pendingSlot.endTime),
        purpose: 'Legacy Pending Session',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const legacyApprovedId = insertResult.insertedIds[0].toString();
    const legacyPendingId = insertResult.insertedIds[1].toString();

    // Availability & overlapping multi-hour submission reject legacy approved slot immediately
    const availRes = await fetch(
      `${baseUrl}/api/resources/${labId}/availability?date=${legacyDate}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(availRes.status, 200);
    const availBody = await availRes.json();
    assert.equal(availBody.slots.find((s) => s.startHour === 10).isAvailable, false);
    assert.equal(availBody.slots.find((s) => s.startHour === 9).isAvailable, true);

    const overlapPostRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clubHeadToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${legacyDate}T09:00:00+05:30`,
        endTime: `${legacyDate}T11:00:00+05:30`,
        purpose: 'Overlaps legacy approved session',
      }),
    });
    assert.equal(overlapPostRes.status, 409);

    // Backfill populates slotStarts idempotently without modifying existing non-slot fields
    const backfillRes = await backfillLegacyBookingSlotStarts();
    assert.equal(backfillRes.updated, 2);

    // Concurrent approval between legacy 1h pending (14:00-15:00) and new 2h pending (13:00-15:00)
    const multiPendingRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${legacyDate}T13:00:00+05:30`,
        endTime: `${legacyDate}T15:00:00+05:30`,
        purpose: 'New multi-hour competing with legacy pending',
      }),
    });
    assert.equal(multiPendingRes.status, 201);
    const multiPendingBody = await multiPendingRes.json();

    const [approveLegacyRes, approveMultiRes] = await Promise.all([
      fetch(`${baseUrl}/api/bookings/${legacyPendingId}/approve`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Concurrent legacy approve' }),
      }),
      fetch(`${baseUrl}/api/bookings/${multiPendingBody.booking.id}/approve`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Concurrent multi-hour approve' }),
      }),
    ]);
    assert.deepEqual(
      [approveLegacyRes.status, approveMultiRes.status].sort((a, b) => a - b),
      [200, 409],
    );

    // Cancelling legacy approved booking releases slot cleanly
    const cancelLegacyRes = await fetch(`${baseUrl}/api/bookings/${legacyApprovedId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(cancelLegacyRes.status, 200);

    const availAfterCancel = await fetch(
      `${baseUrl}/api/resources/${labId}/availability?date=${legacyDate}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    const availAfterCancelBody = await availAfterCancel.json();
    assert.equal(availAfterCancelBody.slots.find((s) => s.startHour === 10).isAvailable, true);
  });

  it('enforces maximum 8 consecutive hours booking duration policy across creation', async () => {
    const policyDate = futureIstDate(15);
    const labId = activeLab._id.toString();

    // 9 and 12 consecutive hours -> rejected with 400
    for (const hours of [9, 12]) {
      const endHour = String(8 + hours).padStart(2, '0');
      const rejectRes = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${facultyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          resourceId: labId,
          startTime: `${policyDate}T08:00:00+05:30`,
          endTime: `${policyDate}T${endHour}:00:00+05:30`,
          purpose: `Exceeds max booking duration (${hours}h)`,
        }),
      });
      assert.equal(rejectRes.status, 400);
      const rejectBody = await rejectRes.json();
      assert.equal(rejectBody.success, false);
      assert.match(rejectBody.message, /8 consecutive hours/i);
    }

    // 8 consecutive hours (08:00-16:00 IST) -> allowed (201)
    const maxAllowedRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${facultyToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        resourceId: labId,
        startTime: `${policyDate}T08:00:00+05:30`,
        endTime: `${policyDate}T16:00:00+05:30`,
        purpose: 'Full-day 8-hour Seminar Workshop',
      }),
    });
    assert.equal(maxAllowedRes.status, 201);
  });
});
