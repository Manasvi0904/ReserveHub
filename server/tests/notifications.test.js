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
  { default: Notification },
  { default: Resource },
  { default: User },
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/Booking.js'),
  import('../models/Notification.js'),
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
    { sub: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion ?? 0 },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

const makeFutureIstSlot = (daysFromNow, startHourIst, durationHours = 1) => {
  const istNow = new Date(Date.now() + (5 * 60 + 30) * 60 * 1000);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const day = istNow.getUTCDate() + daysFromNow;
  const start = new Date(Date.UTC(year, month, day, startHourIst - 5, -30));
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    startTime: start.toISOString(),
    endTime: end.toISOString(),
  };
};

describe('In-app Notification system (/api/notifications & domain hooks)', () => {
  let server;
  let baseUrl;
  let passwordHash;
  let admin1;
  let admin2;
  let pendingAdmin;
  let facultyUser;
  let clubHeadUser;
  let admin1Token;
  let admin2Token;
  let facultyToken;
  let clubHeadToken;
  let activeResource;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run notification tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init(), Notification.init()]);

    passwordHash = await bcrypt.hash('NotifyPass@123', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([
      Notification.deleteMany({}),
      Booking.deleteMany({}),
      Resource.deleteMany({}),
      User.deleteMany({}),
    ]);

    [admin1, admin2, pendingAdmin, facultyUser, clubHeadUser, activeResource] = await Promise.all([
      User.create({
        name: 'Primary Admin',
        email: 'admin1.notify@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
      }),
      User.create({
        name: 'Secondary Admin',
        email: 'admin2.notify@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
      }),
      User.create({
        name: 'Pending Admin',
        email: 'pending.admin.notify@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'pending',
      }),
      User.create({
        name: 'Faculty Requester',
        email: 'faculty.notify@college.edu',
        password: passwordHash,
        role: 'faculty',
        approvalStatus: 'approved',
        institutionalId: 'FAC-NOTIF-101',
        department: 'Computer Science',
      }),
      User.create({
        name: 'Club Head Requester',
        email: 'club.notify@college.edu',
        password: passwordHash,
        role: 'club_head',
        approvalStatus: 'approved',
        institutionalId: 'CLB-NOTIF-202',
        department: 'Electronics',
        clubName: 'AI & Robotics Club',
      }),
      Resource.create({
        name: 'Notification Seminar Hall',
        description: 'Seminar venue for automated notification tests',
        category: 'seminar-hall',
        capacity: 80,
        isActive: true,
      }),
    ]);

    admin1Token = signToken(admin1);
    admin2Token = signToken(admin2);
    facultyToken = signToken(facultyUser);
    clubHeadToken = signToken(clubHeadUser);
  });

  after(async () => {
    await closeServer(server);
    if (mongoose.connection.readyState !== 0 && mongoose.connection.name === TEST_DB_NAME) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  it('creates recipient-scoped and deduplication indexes on Notification collection', async () => {
    const indexes = await Notification.collection.indexes();
    assert.ok(
      indexes.some(
        (idx) => idx.key.recipientId === 1 && idx.key.createdAt === -1 && idx.key.isRead === undefined,
      ),
    );
    assert.ok(
      indexes.some(
        (idx) => idx.key.recipientId === 1 && idx.key.isRead === 1 && idx.key.createdAt === -1,
      ),
    );
    const dedupIndex = indexes.find(
      (idx) => idx.key.recipientId === 1 && idx.key.eventKey === 1,
    );
    assert.ok(dedupIndex);
    assert.equal(dedupIndex.unique, true);
  });

  it('generates registration & approval/rejection notifications only for intended recipients and prevents access for pending/rejected users', async () => {
    const regPayload = {
      name: 'New Pending Faculty',
      email: 'new.pending.fac@college.edu',
      password: 'ValidUserPass@123',
      role: 'faculty',
      institutionalId: 'FAC-NEW-301',
      department: 'Physics',
    };

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    const newUserId = regBody.user.id;

    // Duplicate failed registration must NOT generate extra notifications
    const dupRegRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    assert.equal(dupRegRes.status, 409);

    // Approved admins received 1 registration notification each; pendingAdmin and non-admins received 0
    const admin1Notifs = await (
      await fetch(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${admin1Token}` },
      })
    ).json();
    const admin2Notifs = await (
      await fetch(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${admin2Token}` },
      })
    ).json();
    assert.equal(admin1Notifs.notifications.length, 1);
    assert.equal(admin2Notifs.notifications.length, 1);
    assert.equal(admin1Notifs.notifications[0].type, 'account_registration');
    assert.equal(admin1Notifs.notifications[0].relatedEntity.entityType, 'user');
    assert.equal(admin1Notifs.notifications[0].relatedEntity.entityId, newUserId);

    const pendingAdminCount = await Notification.countDocuments({ recipientId: pendingAdmin._id });
    assert.equal(pendingAdminCount, 0);

    // Pending user cannot access /api/notifications
    const pendingUserToken = signToken({ _id: newUserId, role: 'faculty', tokenVersion: 0 });
    const pendingNotifRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${pendingUserToken}` },
    });
    assert.equal(pendingNotifRes.status, 403);

    // Approve new user -> creates account_approved notification; repeated approve returns 409 with no duplicate
    const approveRes = await fetch(`${baseUrl}/api/admin/users/${newUserId}/approve`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin1Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(approveRes.status, 200);

    const repeatApproveRes = await fetch(`${baseUrl}/api/admin/users/${newUserId}/approve`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin1Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(repeatApproveRes.status, 409);

    const approvedUserNotifsRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${pendingUserToken}` },
    });
    assert.equal(approvedUserNotifsRes.status, 200);
    const approvedUserNotifs = await approvedUserNotifsRes.json();
    assert.equal(approvedUserNotifs.notifications.length, 1);
    assert.equal(approvedUserNotifs.notifications[0].type, 'account_approved');

    // Register a second account and reject it -> DB notification created, rejected user still blocked (403)
    const reg2Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rejected Applicant',
        email: 'rejected.applicant@college.edu',
        password: 'ValidUserPass@123',
        role: 'club_head',
        institutionalId: 'CLB-REJ-302',
        department: 'Mechanical',
        clubName: 'Aero Club',
      }),
    });
    assert.equal(reg2Res.status, 201);
    const rejectedUserId = (await reg2Res.json()).user.id;

    const rejectRes = await fetch(`${baseUrl}/api/admin/users/${rejectedUserId}/reject`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin1Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejectionReason: 'Incomplete verification ID' }),
    });
    assert.equal(rejectRes.status, 200);

    const rejectedUserToken = signToken({ _id: rejectedUserId, role: 'club_head', tokenVersion: 0 });
    const rejectedAccessRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${rejectedUserToken}` },
    });
    assert.equal(rejectedAccessRes.status, 403);

    const rejectedDbNotif = await Notification.findOne({ recipientId: rejectedUserId }).lean();
    assert.equal(rejectedDbNotif.type, 'account_rejected');
    assert.match(rejectedDbNotif.message, /Incomplete verification ID/);
  });

  it('generates booking request, approval, rejection, and cancellation notifications cleanly without duplicates', async () => {
    const slot1 = makeFutureIstSlot(2, 10, 2);
    const slot2 = makeFutureIstSlot(2, 10, 2);

    // 1. Faculty creates booking -> admins notified (booking_requested)
    const create1Res = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${facultyToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resourceId: activeResource._id.toString(),
        ...slot1,
        purpose: 'Distributed algorithms seminar',
      }),
    });
    assert.equal(create1Res.status, 201);
    const booking1Id = (await create1Res.json()).booking.id;

    // Club head creates competing pending booking on same slot -> admins notified once per booking
    const create2Res = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clubHeadToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resourceId: activeResource._id.toString(),
        ...slot2,
        purpose: 'Club tech orientation',
      }),
    });
    assert.equal(create2Res.status, 201);
    const booking2Id = (await create2Res.json()).booking.id;

    // Duplicate same-user pending request fails (409) -> no notification created
    const dupBookingRes = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${facultyToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resourceId: activeResource._id.toString(),
        ...slot1,
        purpose: 'Duplicate attempt',
      }),
    });
    assert.equal(dupBookingRes.status, 409);

    const adminNotifsAfterCreate = await Notification.find({ recipientId: admin1._id })
      .sort({ createdAt: -1 })
      .lean();
    assert.equal(adminNotifsAfterCreate.length, 2);
    assert.ok(adminNotifsAfterCreate.every((n) => n.type === 'booking_requested'));

    // 2. Concurrent approve competition: booking1 approved (200) vs repeated/conflicting approve (409) -> exactly ONE booking_approved
    const [app1Res, appConflictRes] = await Promise.all([
      fetch(`${baseUrl}/api/bookings/${booking1Id}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${admin1Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminNote: 'AV ready' }),
      }),
      fetch(`${baseUrl}/api/bookings/${booking2Id}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${admin1Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    ]);
    assert.deepEqual([app1Res.status, appConflictRes.status].sort(), [200, 409]);

    const approvedBookingId = app1Res.status === 200 ? booking1Id : booking2Id;
    const rejectedCandidateId = app1Res.status === 200 ? booking2Id : booking1Id;
    const winnerId = app1Res.status === 200 ? facultyUser._id : clubHeadUser._id;
    const loserToken = app1Res.status === 200 ? clubHeadToken : facultyToken;
    const loserId = app1Res.status === 200 ? clubHeadUser._id : facultyUser._id;

    // 3. Reject the competing pending booking -> notifies only loser requester
    const rejectBookingRes = await fetch(`${baseUrl}/api/bookings/${rejectedCandidateId}/reject`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin2Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminNote: 'Slot assigned to concurrent event' }),
    });
    assert.equal(rejectBookingRes.status, 200);

    // Repeat reject fails (409) -> zero duplicates
    const repeatRejectRes = await fetch(`${baseUrl}/api/bookings/${rejectedCandidateId}/reject`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin2Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(repeatRejectRes.status, 409);

    const winnerNotifs = await Notification.find({ recipientId: winnerId }).lean();
    assert.equal(winnerNotifs.length, 1);
    assert.equal(winnerNotifs[0].type, 'booking_approved');

    const loserNotifs = await Notification.find({ recipientId: loserId }).lean();
    assert.equal(loserNotifs.length, 1);
    assert.equal(loserNotifs[0].type, 'booking_rejected');

    // 4. Winner cancels approved booking -> notifies approved admins once (booking_cancelled)
    const winnerToken = app1Res.status === 200 ? facultyToken : clubHeadToken;
    const cancelRes = await fetch(`${baseUrl}/api/bookings/${approvedBookingId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${winnerToken}` },
    });
    assert.equal(cancelRes.status, 200);

    // Non-owner cannot cancel -> no extra notification
    const forbiddenCancelRes = await fetch(`${baseUrl}/api/bookings/${approvedBookingId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${loserToken}` },
    });
    assert.equal(forbiddenCancelRes.status, 403);

    const adminCancelNotifs = await Notification.find({
      recipientId: admin2._id,
      type: 'booking_cancelled',
    }).lean();
    assert.equal(adminCancelNotifs.length, 1);
    assert.equal(adminCancelNotifs[0].relatedEntity.entityId.toString(), approvedBookingId);
  });

  it('enforces authentication, ownership, pagination, newest-first ordering, unread counts, and mark-read actions', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/notifications`);
    assert.equal(unauthRes.status, 401);

    const baseTime = Date.now() - 60_000;
    const createdFacultyNotifs = [];
    for (let i = 0; i < 5; i += 1) {
      createdFacultyNotifs.push({
        recipientId: facultyUser._id,
        type: 'booking_approved',
        title: `Notification #${i + 1}`,
        message: `Booking update sequence ${i + 1}`,
        isRead: i === 0, // oldest one already read, 4 unread (#2..#5)
        createdAt: new Date(baseTime + i * 1000),
        updatedAt: new Date(baseTime + i * 1000),
      });
    }
    createdFacultyNotifs.push({
      recipientId: clubHeadUser._id,
      type: 'account_approved',
      title: 'Other user notification',
      message: 'Private club head message',
      isRead: false,
      createdAt: new Date(baseTime + 10_000),
      updatedAt: new Date(baseTime + 10_000),
    });

    const inserted = await Notification.insertMany(createdFacultyNotifs);
    const facultyLatestId = inserted[4]._id.toString();
    const clubHeadNotifId = inserted[5]._id.toString();

    // Unread count accuracy
    const countRes1 = await fetch(`${baseUrl}/api/notifications/unread-count`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(countRes1.status, 200);
    assert.equal((await countRes1.json()).unreadCount, 4);

    // Pagination page 1 & newest-first order
    const page1Res = await fetch(`${baseUrl}/api/notifications?page=1&limit=2`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(page1Res.status, 200);
    const page1 = await page1Res.json();
    assert.equal(page1.notifications.length, 2);
    assert.equal(page1.notifications[0].title, 'Notification #5');
    assert.equal(page1.notifications[1].title, 'Notification #4');
    assert.equal(page1.unreadCount, 4);
    assert.deepEqual(page1.pagination, {
      page: 1,
      limit: 2,
      total: 5,
      totalPages: 3,
      hasMore: true,
    });

    // Pagination page 3
    const page3Res = await fetch(`${baseUrl}/api/notifications?page=3&limit=2`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    const page3 = await page3Res.json();
    assert.equal(page3.notifications.length, 1);
    assert.equal(page3.notifications[0].title, 'Notification #1');
    assert.equal(page3.pagination.hasMore, false);

    // Ownership enforcement: faculty cannot mark club head notification read
    const crossUserRes = await fetch(`${baseUrl}/api/notifications/${clubHeadNotifId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(crossUserRes.status, 403);

    // Invalid ID & non-existent ID & invalid query param checks
    assert.equal(
      (
        await fetch(`${baseUrl}/api/notifications/invalid-id/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${facultyToken}` },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/notifications/${new mongoose.Types.ObjectId().toString()}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${facultyToken}` },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/notifications?limit=200`, {
          headers: { Authorization: `Bearer ${facultyToken}` },
        })
      ).status,
      400,
    );

    // Mark one read -> unreadCount decrements 4 -> 3; repeat is idempotent
    const markOneRes = await fetch(`${baseUrl}/api/notifications/${facultyLatestId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(markOneRes.status, 200);
    const markOneBody = await markOneRes.json();
    assert.equal(markOneBody.notification.isRead, true);
    assert.ok(markOneBody.notification.readAt);
    assert.equal(markOneBody.unreadCount, 3);

    const repeatMarkOne = await fetch(`${baseUrl}/api/notifications/${facultyLatestId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(repeatMarkOne.status, 200);
    assert.equal((await repeatMarkOne.json()).unreadCount, 3);

    // Mark all read -> clears remaining 3 unread for faculty, leaves clubHead unread intact
    const markAllRes = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(markAllRes.status, 200);
    const markAllBody = await markAllRes.json();
    assert.equal(markAllBody.modifiedCount, 3);
    assert.equal(markAllBody.unreadCount, 0);

    const clubHeadUnread = await (
      await fetch(`${baseUrl}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${clubHeadToken}` },
      })
    ).json();
    assert.equal(clubHeadUnread.unreadCount, 1);
  });

  it('does not corrupt registration, approval, or booking operations if notification persistence fails', async () => {
    const origInsertMany = Notification.insertMany.bind(Notification);
    const origConsoleError = console.error;
    const loggedErrors = [];
    Notification.insertMany = async () => {
      throw new Error('Simulated notification DB failure');
    };
    console.error = (...args) => loggedErrors.push(args.map(String).join(' '));

    try {
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Resilient Faculty',
          email: 'resilient.faculty@college.edu',
          password: 'ValidUserPass@123',
          role: 'faculty',
          institutionalId: 'FAC-RES-401',
          department: 'Mathematics',
        }),
      });
      assert.equal(regRes.status, 201);
      const userId = (await regRes.json()).user.id;

      const approveRes = await fetch(`${baseUrl}/api/admin/users/${userId}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${admin1Token}` },
      });
      assert.equal(approveRes.status, 200);

      const bookingRes = await fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${facultyToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resourceId: activeResource._id.toString(),
          ...makeFutureIstSlot(3, 14, 1),
          purpose: 'Resilience booking test',
        }),
      });
      assert.equal(bookingRes.status, 201);
      const bookingId = (await bookingRes.json()).booking.id;

      const bookingApproveRes = await fetch(`${baseUrl}/api/bookings/${bookingId}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${admin1Token}` },
      });
      assert.equal(bookingApproveRes.status, 200);
      assert.ok(loggedErrors.length >= 4);
    } finally {
      Notification.insertMany = origInsertMany;
      console.error = origConsoleError;
    }
  });

  it('handles concurrent mark-one-read, unreadOnly pagination, MAX_PAGE bounds, and partial duplicate eventKeys', async () => {
    const items = await Notification.insertMany([
      {
        recipientId: facultyUser._id,
        type: 'booking_approved',
        title: 'Unread A',
        message: 'First unread',
        isRead: false,
        eventKey: 'custom:a',
        createdAt: new Date(Date.now() - 3000),
      },
      {
        recipientId: facultyUser._id,
        type: 'booking_rejected',
        title: 'Already Read',
        message: 'Read item',
        isRead: true,
        readAt: new Date(),
        eventKey: 'custom:b',
        createdAt: new Date(Date.now() - 2000),
      },
      {
        recipientId: facultyUser._id,
        type: 'booking_approved',
        title: 'Unread B',
        message: 'Second unread',
        isRead: false,
        eventKey: 'custom:c',
        createdAt: new Date(Date.now() - 1000),
      },
    ]);

    // MAX_PAGE bound (> 10000) returns 400 rather than MongoDB 32-bit skip overflow 500
    const overflowPageRes = await fetch(`${baseUrl}/api/notifications?page=10001`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(overflowPageRes.status, 400);

    // unreadOnly=true returns only unread records with matching pagination total
    const unreadOnlyRes = await fetch(`${baseUrl}/api/notifications?unreadOnly=true&limit=1`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(unreadOnlyRes.status, 200);
    const unreadOnlyBody = await unreadOnlyRes.json();
    assert.equal(unreadOnlyBody.notifications.length, 1);
    assert.equal(unreadOnlyBody.notifications[0].title, 'Unread B');
    assert.equal(unreadOnlyBody.pagination.total, 2);
    assert.equal(unreadOnlyBody.unreadCount, 2);

    // Concurrent mark-one-read race on same notification returns 200 cleanly and decrements once
    const targetId = items[2]._id.toString();
    const [race1, race2] = await Promise.all([
      fetch(`${baseUrl}/api/notifications/${targetId}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${facultyToken}` },
      }),
      fetch(`${baseUrl}/api/notifications/${targetId}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${facultyToken}` },
      }),
    ]);
    assert.equal(race1.status, 200);
    assert.equal(race2.status, 200);

    const remainingUnread = await (
      await fetch(`${baseUrl}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${facultyToken}` },
      })
    ).json();
    assert.equal(remainingUnread.unreadCount, 1);

    // Partial duplicate batch insert leaves second recipient delivered without failing existing key
    await assert.rejects(
      Notification.insertMany(
        [
          {
            recipientId: facultyUser._id,
            type: 'booking_approved',
            title: 'Duplicate custom:a',
            message: 'Should be rejected by unique index',
            eventKey: 'custom:a',
          },
          {
            recipientId: clubHeadUser._id,
            type: 'booking_approved',
            title: 'Fresh club notification',
            message: 'Should succeed for second recipient',
            eventKey: 'custom:a',
          },
        ],
        { ordered: false },
      ),
    );
    assert.equal(await Notification.countDocuments({ recipientId: clubHeadUser._id }), 1);
  });
});
