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
  { getIstDateString, shiftIstDateString },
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

describe('Alternative slot suggestions API (/api/resources/:id/availability/suggestions)', () => {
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
  let seminarHall;
  let inactiveRoom;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run suggestion tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);

    passwordHash = await bcrypt.hash('SuggestPass123!', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([Booking.deleteMany({}), Resource.deleteMany({}), User.deleteMany({})]);

    [adminUser, facultyUser, clubHeadUser, pendingUser] = await User.create([
      {
        name: 'Suggest Admin',
        email: 'suggest.admin@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
      },
      {
        name: 'Suggest Faculty',
        email: 'suggest.faculty@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-950',
        department: 'Computer Science',
        approvalStatus: 'approved',
      },
      {
        name: 'Suggest Club Head',
        email: 'suggest.club@college.edu',
        password: passwordHash,
        role: 'club_head',
        institutionalId: 'CLB-951',
        department: 'IT',
        clubName: 'AI Guild',
        approvalStatus: 'approved',
      },
      {
        name: 'Suggest Pending',
        email: 'suggest.pending@college.edu',
        password: passwordHash,
        role: 'faculty',
        institutionalId: 'FAC-952',
        department: 'Math',
        approvalStatus: 'pending',
      },
    ]);

    adminToken = signToken(adminUser);
    facultyToken = signToken(facultyUser);
    clubHeadToken = signToken(clubHeadUser);
    pendingToken = signToken(pendingUser);

    [seminarHall, inactiveRoom] = await Resource.create([
      {
        name: 'Seminar Hall',
        description: 'Large hall for suggestions testing',
        category: 'seminar-hall',
        capacity: 100,
        isActive: true,
      },
      {
        name: 'Inactive Suggestion Room',
        description: 'Currently disabled',
        category: 'meeting-room',
        capacity: 8,
        isActive: false,
      },
    ]);
  });

  after(async () => {
    await closeServer(server);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('enforces auth, role/approval access, resource visibility, and strict query validation', async () => {
    const today = getIstDateString(new Date());
    const hallId = seminarHall._id.toString();
    const inactiveId = inactiveRoom._id.toString();
    const missingId = new mongoose.Types.ObjectId().toString();

    const unauthRes = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${today}&startHour=14&durationHours=2`,
    );
    assert.equal(unauthRes.status, 401);

    const pendingRes = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${today}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${pendingToken}` } },
    );
    assert.equal(pendingRes.status, 403);

    const clubRes = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${shiftIstDateString(today, 2)}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${clubHeadToken}` } },
    );
    assert.equal(clubRes.status, 200);

    // Missing / inactive resource visibility
    const nonAdminInactiveRes = await fetch(
      `${baseUrl}/api/resources/${inactiveId}/availability/suggestions?date=${today}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(nonAdminInactiveRes.status, 404);

    const adminInactiveRes = await fetch(
      `${baseUrl}/api/resources/${inactiveId}/availability/suggestions?date=${today}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(adminInactiveRes.status, 400);

    const missingRes = await fetch(
      `${baseUrl}/api/resources/${missingId}/availability/suggestions?date=${today}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(missingRes.status, 404);

    const badIdRes = await fetch(
      `${baseUrl}/api/resources/invalid-id/availability/suggestions?date=${today}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(badIdRes.status, 400);

    // Invalid, missing, duplicate, past-date, boundary, unexpected queries -> 400
    const yesterday = shiftIstDateString(today, -1);
    const futureDate = shiftIstDateString(today, 2);
    for (const query of [
      '',
      `?date=${futureDate}&startHour=14`,
      `?date=${futureDate}&durationHours=2`,
      `?startHour=14&durationHours=2`,
      `?date=${yesterday}&startHour=14&durationHours=2`,
      `?date=2026-02-30&startHour=14&durationHours=2`,
      `?date=${futureDate}&startHour=7&durationHours=1`,
      `?date=${futureDate}&startHour=20&durationHours=1`,
      `?date=${futureDate}&startHour=14.5&durationHours=2`,
      `?date=${futureDate}&startHour=14&durationHours=0`,
      `?date=${futureDate}&startHour=10&durationHours=9`,
      `?date=${futureDate}&startHour=19&durationHours=2`,
      `?date=${futureDate}&startHour=14&durationHours=2&extra=1`,
      `?date=${futureDate}&startHour=14&startHour=15&durationHours=2`,
    ]) {
      const badRes = await fetch(
        `${baseUrl}/api/resources/${hallId}/availability/suggestions${query}`,
        { headers: { Authorization: `Bearer ${facultyToken}` } },
      );
      assert.equal(badRes.status, 400, `Expected 400 for query ${query}`);
    }
  });

  it('allows elapsed startHour search reference on today without ever suggesting elapsed slots', async () => {
    const today = getIstDateString(new Date());
    const hallId = seminarHall._id.toString();

    const res = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${today}&startHour=8&durationHours=2`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.suggestions.length <= 3);

    const nowMs = Date.now();
    for (const s of body.suggestions) {
      assert.ok(new Date(s.startTime).getTime() > nowMs);
      assert.equal(s.durationHours, 2);
      assert.ok(!(s.date === today && s.startHour === 8));
    }
  });

  it('ranks same-day suggestions by proximity with earlier tie-breaker, excludes original range, and limits to 3', async () => {
    const targetDate = shiftIstDateString(getIstDateString(new Date()), 5);
    const hallId = seminarHall._id.toString();

    // Block 13:00-14:00 and 14:00-16:00 (2h preference at 14:00 unavailable; 13:00-15:00 blocked).
    // Also block 15:00-16:00 is covered; leave 11-13? No, leave:
    // 08-13 open => candidate 2h windows before 14:00: 08-10 (diff 6), 09-11 (diff 5), 10-12 (diff 4), 11-13 (diff 3)
    // 16-20 open => candidate 2h windows after 14:00: 16-18 (diff 2), 17-19 (diff 3), 18-20 (diff 4)
    // Wait: let's also keep 12-14 OPEN (by booking only 14:00-16:00!) so 12:00-14:00 (diff=2) ties with 16:00-18:00 (diff=2)!
    await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: seminarHall._id,
        ...buildIstSlot(targetDate, 14, 2),
        purpose: 'Private Keynote Reservation — redact',
        status: 'approved',
      },
      {
        // Pending and cancelled bookings elsewhere must NOT block 12:00-14:00 or 16:00-18:00
        userId: clubHeadUser._id,
        resourceId: seminarHall._id,
        ...buildIstSlot(targetDate, 12, 2),
        purpose: 'Pending session does not block',
        status: 'pending',
      },
      {
        userId: facultyUser._id,
        resourceId: seminarHall._id,
        ...buildIstSlot(targetDate, 16, 1),
        purpose: 'Cancelled session does not block',
        status: 'cancelled',
      },
    ]);

    const res = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${targetDate}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(res.status, 200);
    const rawText = await res.text();
    const body = JSON.parse(rawText);

    // Privacy check: zero booking purpose / user PII leaked
    assert.equal(rawText.includes('Private Keynote Reservation'), false);
    assert.equal(rawText.includes('suggest.faculty@college.edu'), false);

    assert.deepEqual(body.requested, {
      date: targetDate,
      startHour: 14,
      endHour: 16,
      durationHours: 2,
    });

    assert.equal(body.suggestions.length, 3);
    // Closest to 14:00 (2h):
    // 1) 12:00-14:00 (diff=2, earlier than 16:00!)
    // 2) 16:00-18:00 (diff=2)
    // 3) 11:00-13:00 (diff=3, earlier than 17:00!)
    assert.deepEqual(
      body.suggestions.map((s) => ({
        date: s.date,
        startHour: s.startHour,
        endHour: s.endHour,
        durationHours: s.durationHours,
        label: s.label,
      })),
      [
        { date: targetDate, startHour: 12, endHour: 14, durationHours: 2, label: '12:00 - 14:00' },
        { date: targetDate, startHour: 16, endHour: 18, durationHours: 2, label: '16:00 - 18:00' },
        { date: targetDate, startHour: 11, endHour: 13, durationHours: 2, label: '11:00 - 13:00' },
      ],
    );
  });

  it('falls back to future days cleanly across month/year boundaries and returns [] when all 8 days are blocked', async () => {
    const hallId = seminarHall._id.toString();
    // Year boundary: 2026-12-31 is today-future in 2026-12-14 test clock -> next 7 days span 2027-01-01..2027-01-07
    const yearEndDate = '2026-12-31';
    const nextYearDay1 = '2027-01-01';
    const nextYearDay2 = '2027-01-02';

    // Fill 2026-12-31 except 18:00-20:00 (1 same-day 2h slot at diff 4 from 14:00)
    // Fill 2027-01-01 except 14:00-16:00 (exact pref startHour on next day) and 10:00-12:00 (diff 4)
    await Booking.create([
      { userId: facultyUser._id, resourceId: seminarHall._id, ...buildIstSlot(yearEndDate, 8, 10), purpose: 'Dec 31 full daytime block', status: 'approved' },
      { userId: facultyUser._id, resourceId: seminarHall._id, ...buildIstSlot(nextYearDay1, 8, 2), purpose: 'Jan 1 8-10', status: 'approved' },
      { userId: facultyUser._id, resourceId: seminarHall._id, ...buildIstSlot(nextYearDay1, 12, 2), purpose: 'Jan 1 12-14', status: 'approved' },
      { userId: facultyUser._id, resourceId: seminarHall._id, ...buildIstSlot(nextYearDay1, 16, 4), purpose: 'Jan 1 16-20', status: 'approved' },
    ]);

    const boundaryRes = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${yearEndDate}&startHour=14&durationHours=2`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(boundaryRes.status, 200);
    const boundaryBody = await boundaryRes.json();

    assert.equal(boundaryBody.suggestions.length, 3);
    assert.deepEqual(
      boundaryBody.suggestions.map((s) => ({ date: s.date, label: s.label })),
      [
        { date: yearEndDate, label: '18:00 - 20:00' },
        { date: nextYearDay1, label: '14:00 - 16:00' },
        { date: nextYearDay1, label: '10:00 - 12:00' },
      ],
    );

    // Now block ALL 8 days (day 0 through day +7) completely for 2-hour durations -> returns []
    const fullAnchor = shiftIstDateString(getIstDateString(new Date()), 20);
    const fullBookings = [];
    for (let offset = 0; offset <= 7; offset += 1) {
      const d = shiftIstDateString(fullAnchor, offset);
      // Leave only 1-hour isolated slots open (09-10, 11-12, 13-14, 15-16, 17-18, 19-20 open; 08,10,12,14,16,18 booked)
      // Wait: simpler -> book the entire 08:00-20:00 (12 hours) each day!
      fullBookings.push({
        userId: clubHeadUser._id,
        resourceId: seminarHall._id,
        ...buildIstSlot(d, 8, 12),
        purpose: `Full day block ${d}`,
        status: 'approved',
      });
    }
    // Also verify nextYearDay2 isn't interfering cleanly
    void nextYearDay2;
    await Booking.create(fullBookings);

    const emptyRes = await fetch(
      `${baseUrl}/api/resources/${hallId}/availability/suggestions?date=${fullAnchor}&startHour=10&durationHours=2`,
      { headers: { Authorization: `Bearer ${facultyToken}` } },
    );
    assert.equal(emptyRes.status, 200);
    const emptyBody = await emptyRes.json();
    assert.deepEqual(emptyBody.suggestions, []);
  });
});
