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
  { getIstDateString, getIstWeekRange, shiftIstDateString },
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/Booking.js'),
  import('../models/Resource.js'),
  import('../models/User.js'),
  import('../utils/slotTime.js'),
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

const buildIstSlot = (dateStr, startHour, hours = 1) => {
  const start = new Date(`${dateStr}T${String(startHour).padStart(2, '0')}:00:00+05:30`);
  const end = new Date(start.getTime() + hours * 60 * 60 * 1000);
  return {
    startTime: start.toISOString(),
    endTime: end.toISOString(),
  };
};

describe('Weekly resource availability API (/api/resources/:id/availability/week)', () => {
  let server;
  let baseUrl;
  let passwordHash;
  let adminUser;
  let facultyUser;
  let clubHeadUser;
  let pendingUser;
  let adminToken;
  let facultyToken;
  let clubHeadToken;
  let pendingToken;
  let activeLab;
  let inactiveRoom;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run weekly availability tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);

    passwordHash = await bcrypt.hash('WeeklyPass123!', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([Booking.deleteMany({}), Resource.deleteMany({}), User.deleteMany({})]);

    [adminUser, facultyUser, clubHeadUser, pendingUser] = await User.create([
      {
        name: 'Weekly Admin',
        email: 'weekly.admin@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
      },
      {
        name: 'Weekly Faculty',
        email: 'weekly.faculty@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-701',
        department: 'Computer Science',
        approvalStatus: 'approved',
      },
      {
        name: 'Weekly Club Head',
        email: 'weekly.club@college.edu',
        password: passwordHash,
        role: 'club_head',
        institutionalId: 'CLB-702',
        department: 'IT',
        clubName: 'Web Guild',
        approvalStatus: 'approved',
      },
      {
        name: 'Pending Faculty',
        email: 'weekly.pending@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-703',
        department: 'Physics',
        approvalStatus: 'pending',
      },
    ]);

    adminToken = signToken(adminUser);
    facultyToken = signToken(facultyUser);
    clubHeadToken = signToken(clubHeadUser);
    pendingToken = signToken(pendingUser);

    [activeLab, inactiveRoom] = await Resource.create([
      {
        name: 'Weekly Calendar Lab',
        description: 'Computer lab for weekly calendar verification',
        category: 'laboratory',
        capacity: 40,
        isActive: true,
      },
      {
        name: 'Inactive Weekly Room',
        description: 'Currently offline',
        category: 'meeting-room',
        capacity: 10,
        isActive: false,
      },
    ]);
  });

  after(async () => {
    await closeServer(server);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('enforces auth, approvalStatus, resource visibility, and strict weekly query validation', async () => {
    const today = getIstDateString(new Date());
    const labId = activeLab._id.toString();
    const inactiveId = inactiveRoom._id.toString();
    const missingId = new mongoose.Types.ObjectId().toString();

    const unauthRes = await fetch(`${baseUrl}/api/resources/${labId}/availability/week?date=${today}`);
    assert.equal(unauthRes.status, 401);

    const pendingRes = await fetch(
      `${baseUrl}/api/resources/${labId}/availability/week?date=${today}`,
      { headers: { Authorization: `Bearer ${pendingToken}` } },
    );
    assert.equal(pendingRes.status, 403);

    // Non-admin sees 404 on inactive/missing; admin sees 400 on inactive, 404 on missing
    const nonAdminInactiveRes = await fetch(
      `${baseUrl}/api/resources/${inactiveId}/availability/week?date=${today}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(nonAdminInactiveRes.status, 404);

    const adminInactiveRes = await fetch(
      `${baseUrl}/api/resources/${inactiveId}/availability/week?date=${today}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminInactiveRes.status, 400);

    const missingRes = await fetch(
      `${baseUrl}/api/resources/${missingId}/availability/week?date=${today}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(missingRes.status, 404);

    const badIdRes = await fetch(
      `${baseUrl}/api/resources/not-an-object-id/availability/week?date=${today}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(badIdRes.status, 400);

    // Invalid / missing / duplicate / unexpected / completely past dates -> 400
    const pastWeekDate = shiftIstDateString(today, -14);
    for (const badQuery of [
      '',
      '?date=2026/12/20',
      '?date=2026-02-29',
      '?date=2026-02-30',
      `?date=${today}&extra=1`,
      `?date=${today}&date=${today}`,
      `?date=${pastWeekDate}`,
    ]) {
      const badRes = await fetch(
        `${baseUrl}/api/resources/${labId}/availability/week${badQuery}`,
        { headers: { Authorization: `Bearer ${facultyToken}` } },
      );
      assert.equal(badRes.status, 400, `Expected 400 for query: ${badQuery}`);
    }
  });

  it('returns identical Monday-Sunday ranges for any anchor in a week and preserves current-week past-slot flags', async () => {
    const today = getIstDateString(new Date());
    const labId = activeLab._id.toString();

    // Anchor on a future Monday and test Monday, Wednesday, Sunday anchors return the exact same week
    const futureAnchor = shiftIstDateString(today, 14);
    const { weekStart, weekEnd, dates } = getIstWeekRange(futureAnchor);
    assert.equal(dates.length, 7);
    assert.equal(new Date(`${weekStart}T00:00:00Z`).getUTCDay(), 1); // Monday
    assert.equal(new Date(`${weekEnd}T00:00:00Z`).getUTCDay(), 0);   // Sunday

    const midWeekDate = dates[2];
    const [monRes, wedRes, sunRes] = await Promise.all([
      fetch(`${baseUrl}/api/resources/${labId}/availability/week?date=${weekStart}`, {
        headers: { Authorization: `Bearer ${facultyToken}` },
      }),
      fetch(`${baseUrl}/api/resources/${labId}/availability/week?date=${midWeekDate}`, {
        headers: { Authorization: `Bearer ${clubHeadToken}` },
      }),
      fetch(`${baseUrl}/api/resources/${labId}/availability/week?date=${weekEnd}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    ]);

    for (const res of [monRes, wedRes, sunRes]) {
      assert.equal(res.status, 200);
    }

    const [monBody, wedBody, sunBody] = await Promise.all([
      monRes.json(),
      wedRes.json(),
      sunRes.json(),
    ]);

    for (const body of [monBody, wedBody, sunBody]) {
      assert.equal(body.success, true);
      assert.equal(body.weekStart, weekStart);
      assert.equal(body.weekEnd, weekEnd);
      assert.equal(body.timezone, 'Asia/Kolkata');
      assert.equal(body.days.length, 7);
      assert.deepEqual(
        body.days.map((d) => d.date),
        dates,
      );
      for (const day of body.days) {
        assert.equal(day.slots.length, 12);
        assert.equal(day.slots[0].startHour, 8);
        assert.equal(day.slots[11].startHour, 19);
      }
    }

    // Current week request: days strictly before today IST must mark all 12 slots isPast=true, isAvailable=false
    const currentWeekRes = await fetch(
      `${baseUrl}/api/resources/${labId}/availability/week?date=${today}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(currentWeekRes.status, 200);
    const currentWeekBody = await currentWeekRes.json();

    const nowMs = Date.now();
    for (const day of currentWeekBody.days) {
      if (day.date < today) {
        assert.ok(day.slots.every((s) => s.isPast === true && s.isAvailable === false));
      } else if (day.date > today) {
        assert.ok(day.slots.every((s) => s.isPast === false && s.isAvailable === true));
      } else {
        for (const s of day.slots) {
          const expectedPast = new Date(s.startTime).getTime() <= nowMs;
          assert.equal(s.isPast, expectedPast);
          assert.equal(s.isAvailable, !expectedPast);
        }
      }
    }
  });

  it('blocks only approved single/multi-hour slots across the week without exposing private booking info', async () => {
    const today = getIstDateString(new Date());
    const labId = activeLab._id.toString();
    const { dates } = getIstWeekRange(shiftIstDateString(today, 21));
    const [monDate, , wedDate, , friDate] = dates;

    await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        ...buildIstSlot(monDate, 9, 1),
        purpose: 'Private Faculty Sync — do not expose',
        status: 'approved',
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        ...buildIstSlot(wedDate, 14, 3), // 14:00 - 17:00 IST (hours 14, 15, 16)
        purpose: 'Confidential Club Prep — 3 hours',
        status: 'approved',
      },
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        ...buildIstSlot(friDate, 10, 1),
        purpose: 'Pending Request Does Not Block',
        status: 'pending',
      },
      {
        userId: clubHeadUser._id,
        resourceId: activeLab._id,
        ...buildIstSlot(friDate, 11, 1),
        purpose: 'Rejected Request Does Not Block',
        status: 'rejected',
      },
      {
        userId: facultyUser._id,
        resourceId: activeLab._id,
        ...buildIstSlot(friDate, 12, 1),
        purpose: 'Cancelled Request Does Not Block',
        status: 'cancelled',
      },
    ]);

    const res = await fetch(
      `${baseUrl}/api/resources/${labId}/availability/week?date=${wedDate}`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(res.status, 200);
    const rawText = await res.text();
    const body = JSON.parse(rawText);

    // Ensure no private booking details appear anywhere in the serialized JSON response
    assert.equal(rawText.includes('Private Faculty Sync'), false);
    assert.equal(rawText.includes('Confidential Club Prep'), false);
    assert.equal(rawText.includes('Pending Request Does Not Block'), false);

    const monSlots = body.days.find((d) => d.date === monDate).slots;
    assert.equal(monSlots.find((s) => s.startHour === 8).isAvailable, true);
    assert.equal(monSlots.find((s) => s.startHour === 9).isAvailable, false);
    assert.equal(monSlots.find((s) => s.startHour === 10).isAvailable, true);

    const wedSlots = body.days.find((d) => d.date === wedDate).slots;
    assert.equal(wedSlots.find((s) => s.startHour === 13).isAvailable, true);
    assert.equal(wedSlots.find((s) => s.startHour === 14).isAvailable, false);
    assert.equal(wedSlots.find((s) => s.startHour === 15).isAvailable, false);
    assert.equal(wedSlots.find((s) => s.startHour === 16).isAvailable, false);
    assert.equal(wedSlots.find((s) => s.startHour === 17).isAvailable, true);

    const friSlots = body.days.find((d) => d.date === friDate).slots;
    for (const hour of [10, 11, 12]) {
      assert.equal(friSlots.find((s) => s.startHour === hour).isAvailable, true);
    }
  });
});
