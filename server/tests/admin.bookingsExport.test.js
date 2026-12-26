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
  { neutralizeCsvFormula, escapeCsvCell, buildCsvDocument },
] = await Promise.all([
  import('../app.js'),
  import('../config/db.js'),
  import('../models/Booking.js'),
  import('../models/Resource.js'),
  import('../models/User.js'),
  import('../utils/csvExport.js'),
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

// RFC 4180 parser for verifying quoted fields with commas, doubled quotes, and newlines
const parseCsv = (csvText) => {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && csvText[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
};

describe('Admin booking CSV export API (/api/admin/bookings/export)', () => {
  let server;
  let baseUrl;
  let passwordHash;
  let adminUser;
  let facultyUser;
  let clubHeadUser;
  let adminToken;
  let facultyToken;
  let clubHeadToken;
  let labResource;
  let seminarResource;

  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run booking export tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);

    passwordHash = await bcrypt.hash('ExportPass@123', 10);
    ({ srv: server, baseUrl } = await startServer(app));
  });

  beforeEach(async () => {
    await Promise.all([Booking.deleteMany({}), Resource.deleteMany({}), User.deleteMany({})]);

    [adminUser, facultyUser, clubHeadUser, labResource, seminarResource] = await Promise.all([
      User.create({
        name: 'ReserveHub Admin',
        email: 'admin.export@college.edu',
        password: passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
      }),
      User.create({
        name: 'Dr. Faculty Export',
        email: 'faculty.export@college.edu',
        password: passwordHash,
        role: 'faculty',
        approvalStatus: 'approved',
        institutionalId: 'FAC-EXP-101',
        department: 'Computer Science',
      }),
      User.create({
        name: 'Club Head Export',
        email: 'club.export@college.edu',
        password: passwordHash,
        role: 'club_head',
        approvalStatus: 'approved',
        institutionalId: 'CLB-EXP-202',
        department: 'Electronics',
        clubName: 'AI & Robotics Club',
      }),
      Resource.create({
        name: 'Advanced AI Lab',
        description: 'GPU research lab',
        category: 'laboratory',
        capacity: 40,
        isActive: true,
      }),
      Resource.create({
        name: 'Main Seminar Hall',
        description: 'Department seminar space',
        category: 'seminar-hall',
        capacity: 120,
        isActive: true,
      }),
    ]);

    adminToken = signToken(adminUser);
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

  it('rejects unauthenticated requests (401) and non-admin or unapproved accounts (403)', async () => {
    const pendingAdmin = await User.create({
      name: 'Pending Admin',
      email: 'pending.admin@college.edu',
      password: passwordHash,
      role: 'admin',
      approvalStatus: 'pending',
    });

    const unauthRes = await fetch(`${baseUrl}/api/admin/bookings/export`);
    assert.equal(unauthRes.status, 401);

    const facultyRes = await fetch(`${baseUrl}/api/admin/bookings/export`, {
      headers: { Authorization: `Bearer ${facultyToken}` },
    });
    assert.equal(facultyRes.status, 403);

    const clubRes = await fetch(`${baseUrl}/api/admin/bookings/export`, {
      headers: { Authorization: `Bearer ${clubHeadToken}` },
    });
    assert.equal(clubRes.status, 403);

    const pendingAdminRes = await fetch(`${baseUrl}/api/admin/bookings/export`, {
      headers: { Authorization: `Bearer ${signToken(pendingAdmin)}` },
    });
    assert.equal(pendingAdminRes.status, 403);
  });

  it('exports bookings as CSV with Asia/Kolkata times, review details, and zero PII/credentials', async () => {
    const approvedStart = new Date('2026-12-28T03:30:00.000Z'); // 09:00 IST on 2026-12-28
    const approvedEnd = new Date('2026-12-28T05:30:00.000Z'); // 11:00 IST on 2026-12-28
    const reviewedAt = new Date('2026-12-27T09:15:00.000Z'); // 2026-12-27 14:45 IST

    const approvedBooking = await Booking.create({
      userId: facultyUser._id,
      resourceId: labResource._id,
      startTime: approvedStart,
      endTime: approvedEnd,
      purpose: 'Distributed systems workshop',
      status: 'approved',
      reviewedBy: adminUser._id,
      reviewedAt,
      adminNote: 'Approved with projector setup',
    });

    const pendingBooking = await Booking.create({
      userId: clubHeadUser._id,
      resourceId: seminarResource._id,
      startTime: new Date('2026-12-29T08:30:00.000Z'), // 14:00 IST on 2026-12-29
      endTime: new Date('2026-12-29T09:30:00.000Z'), // 15:00 IST on 2026-12-29
      purpose: 'Robotics orientation session',
      status: 'pending',
    });

    const res = await fetch(`${baseUrl}/api/admin/bookings/export`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Origin: 'http://localhost:5173',
      },
    });

    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /^text\/csv;\s*charset=utf-8/i);
    assert.match(
      res.headers.get('content-disposition') || '',
      /^attachment;\s*filename="reservehub-bookings-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    assert.match(res.headers.get('access-control-expose-headers') || '', /Content-Disposition/i);

    const csvText = await res.text();
    assert.equal(csvText.includes(passwordHash), false);
    assert.equal(csvText.includes('faculty.export@college.edu'), false);
    assert.equal(csvText.includes('admin.export@college.edu'), false);
    assert.equal(csvText.includes('FAC-EXP-101'), false);

    const rows = parseCsv(csvText);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows[0], [
      'Booking ID',
      'Resource Name',
      'Requester Name',
      'Requester Role',
      'Booking Date (IST)',
      'Start Time (IST)',
      'End Time (IST)',
      'Duration (Hours)',
      'Purpose',
      'Status',
      'Reviewed By',
      'Reviewed At (IST)',
      'Admin Note',
    ]);

    // Sorted by startTime desc: pending (Dec 29) first, approved (Dec 28) second
    assert.deepEqual(rows[1], [
      pendingBooking._id.toString(),
      'Main Seminar Hall',
      'Club Head Export',
      'club_head',
      '2026-12-29',
      '14:00',
      '15:00',
      '1',
      'Robotics orientation session',
      'pending',
      '',
      '',
      '',
    ]);

    assert.deepEqual(rows[2], [
      approvedBooking._id.toString(),
      'Advanced AI Lab',
      'Dr. Faculty Export',
      'faculty',
      '2026-12-28',
      '09:00',
      '11:00',
      '2',
      'Distributed systems workshop',
      'approved',
      'ReserveHub Admin',
      '2026-12-27 14:45',
      'Approved with projector setup',
    ]);
  });

  it('filters exported bookings accurately by status, resourceId, userId, and single/paired IST date bounds', async () => {
    await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: labResource._id,
        startTime: new Date('2026-12-27T04:30:00.000Z'), // 2026-12-27 10:00 IST
        endTime: new Date('2026-12-27T05:30:00.000Z'),
        purpose: 'Lab slot day 1',
        status: 'approved',
      },
      {
        userId: facultyUser._id,
        resourceId: labResource._id,
        startTime: new Date('2026-12-28T06:30:00.000Z'), // 2026-12-28 12:00 IST
        endTime: new Date('2026-12-28T08:30:00.000Z'),
        purpose: 'Lab slot day 2',
        status: 'approved',
      },
      {
        userId: clubHeadUser._id,
        resourceId: seminarResource._id,
        startTime: new Date('2026-12-29T06:30:00.000Z'), // 2026-12-29 12:00 IST
        endTime: new Date('2026-12-29T07:30:00.000Z'),
        purpose: 'Seminar slot day 3',
        status: 'rejected',
      },
    ]);

    const filteredRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?status=approved&resourceId=${labResource._id.toString()}&startDate=2026-12-28&endDate=2026-12-28`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(filteredRes.status, 200);
    const filteredRows = parseCsv(await filteredRes.text());
    assert.equal(filteredRows.length, 2);
    assert.equal(filteredRows[1][8], 'Lab slot day 2');

    // startDate only (>= 2026-12-28 IST)
    const startOnlyRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?startDate=2026-12-28`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(startOnlyRes.status, 200);
    const startOnlyRows = parseCsv(await startOnlyRes.text());
    assert.equal(startOnlyRows.length, 3);
    assert.equal(startOnlyRows[1][8], 'Seminar slot day 3');
    assert.equal(startOnlyRows[2][8], 'Lab slot day 2');

    // endDate only (<= 2026-12-28 IST)
    const endOnlyRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?endDate=2026-12-28`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(endOnlyRes.status, 200);
    const endOnlyRows = parseCsv(await endOnlyRes.text());
    assert.equal(endOnlyRows.length, 3);
    assert.equal(endOnlyRows[1][8], 'Lab slot day 2');
    assert.equal(endOnlyRows[2][8], 'Lab slot day 1');

    // userId filtering
    const userFilterRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?userId=${clubHeadUser._id.toString()}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(userFilterRes.status, 200);
    const userRows = parseCsv(await userFilterRes.text());
    assert.equal(userRows.length, 2);
    assert.equal(userRows[1][2], 'Club Head Export');
    assert.equal(userRows[1][8], 'Seminar slot day 3');

    // Invalid date range: startDate > endDate -> 400
    const reversedRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?startDate=2026-12-29&endDate=2026-12-28`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(reversedRes.status, 400);

    // Invalid calendar date -> 400
    const badDateRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?startDate=2026-02-30`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(badDateRes.status, 400);

    // Unexpected query parameter -> 400
    const unexpectedRes = await fetch(
      `${baseUrl}/api/admin/bookings/export?page=1`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(unexpectedRes.status, 400);
  });

  it('escapes commas, quotes, newlines, Unicode and neutralizes leading whitespace/control formula payloads', async () => {
    assert.equal(neutralizeCsvFormula('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(neutralizeCsvFormula('+1+1'), "'+1+1");
    assert.equal(neutralizeCsvFormula('-cmd|calc'), "'-cmd|calc");
    assert.equal(neutralizeCsvFormula('@SUM(1,1)'), "'@SUM(1,1)");
    assert.equal(neutralizeCsvFormula('\t=1+1'), "'\t=1+1");
    assert.equal(neutralizeCsvFormula(' =1+1'), "' =1+1");
    assert.equal(neutralizeCsvFormula('\n=cmd|calc'), "'\n=cmd|calc");
    assert.equal(neutralizeCsvFormula('\u000B+1+1'), "'\u000B+1+1");
    assert.equal(neutralizeCsvFormula('\u00A0@SUM(1,1)'), "'\u00A0@SUM(1,1)");
    assert.equal(neutralizeCsvFormula('\u200B=1+1'), "'\u200B=1+1");
    assert.equal(neutralizeCsvFormula('\u0000=1+1'), "'\u0000=1+1");
    assert.equal(neutralizeCsvFormula('Workshop — Café'), 'Workshop — Café');
    assert.equal(escapeCsvCell('Line "A",\nLine B'), '"Line ""A"",\nLine B"');
    assert.equal(buildCsvDocument(['Col1', 'Col2'], []), 'Col1,Col2\r\n');

    const formulaResource = await Resource.create({
      name: '\u00A0=Lab Alpha',
      description: 'Test leading NBSP formula in resource name',
      category: 'laboratory',
      capacity: 10,
      isActive: true,
    });
    // Bypass schema trim to verify raw untrimmed DB payload protection via export
    await Resource.collection.updateOne(
      { _id: formulaResource._id },
      { $set: { name: '\n=Lab Alpha' } },
    );

    const unicodePurpose = 'Workshop — Café ☕ (हिन्दी), line1\n"line2"';
    await Booking.create({
      userId: facultyUser._id,
      resourceId: formulaResource._id,
      startTime: new Date('2026-12-28T03:30:00.000Z'),
      endTime: new Date('2026-12-28T04:30:00.000Z'),
      purpose: unicodePurpose,
      status: 'rejected',
      reviewedBy: adminUser._id,
      reviewedAt: new Date('2026-12-27T10:00:00.000Z'),
      adminNote: '+SUM(1,2) "needs review"',
    });

    const res = await fetch(`${baseUrl}/api/admin/bookings/export`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);
    const csvText = await res.text();
    const rows = parseCsv(csvText);
    assert.equal(rows.length, 2);
    assert.equal(rows[1][1], "'\n=Lab Alpha");
    assert.equal(rows[1][8], unicodePurpose);
    assert.equal(rows[1][12], '\'+SUM(1,2) "needs review"');
  });

  it('handles IST midnight rollover boundaries and orphaned null references safely', async () => {
    // 2026-12-27T19:30:00Z = 2026-12-28 01:00 IST (rolled over to Dec 28 in Asia/Kolkata)
    // 2026-12-27T18:00:00Z = 2026-12-27 23:30 IST (still Dec 27 in Asia/Kolkata)
    const deletedUserId = new mongoose.Types.ObjectId();
    const deletedResourceId = new mongoose.Types.ObjectId();

    await Booking.create([
      {
        userId: facultyUser._id,
        resourceId: labResource._id,
        startTime: new Date('2026-12-27T19:30:00.000Z'),
        endTime: new Date('2026-12-27T20:30:00.000Z'),
        purpose: 'After midnight IST session',
        status: 'approved',
      },
      {
        userId: deletedUserId,
        resourceId: deletedResourceId,
        startTime: new Date('2026-12-27T18:00:00.000Z'),
        endTime: new Date('2026-12-27T18:29:00.000Z'),
        purpose: 'Late night IST session with orphaned refs',
        status: 'pending',
        reviewedBy: deletedUserId,
      },
    ]);

    const dec28Res = await fetch(
      `${baseUrl}/api/admin/bookings/export?startDate=2026-12-28&endDate=2026-12-28`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(dec28Res.status, 200);
    const dec28Rows = parseCsv(await dec28Res.text());
    assert.equal(dec28Rows.length, 2);
    assert.equal(dec28Rows[1][4], '2026-12-28');
    assert.equal(dec28Rows[1][5], '01:00');
    assert.equal(dec28Rows[1][6], '02:00');

    const dec27Res = await fetch(
      `${baseUrl}/api/admin/bookings/export?startDate=2026-12-27&endDate=2026-12-27`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(dec27Res.status, 200);
    const dec27Rows = parseCsv(await dec27Res.text());
    assert.equal(dec27Rows.length, 2);
    assert.equal(dec27Rows[1][1], '');
    assert.equal(dec27Rows[1][2], '');
    assert.equal(dec27Rows[1][3], '');
    assert.equal(dec27Rows[1][4], '2026-12-27');
    assert.equal(dec27Rows[1][5], '23:30');
    assert.equal(dec27Rows[1][10], '');
  });

  it('returns header-only CSV for empty results and exports all matching rows without pagination caps', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/admin/bookings/export?status=cancelled`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(emptyRes.status, 200);
    assert.match(emptyRes.headers.get('content-type') || '', /^text\/csv;\s*charset=utf-8/i);
    const emptyRows = parseCsv(await emptyRes.text());
    assert.equal(emptyRows.length, 1);
    assert.equal(emptyRows[0][0], 'Booking ID');

    // Create 25 bookings to verify export has no artificial page-size truncation
    const bulkBookings = [];
    for (let i = 0; i < 25; i += 1) {
      const start = new Date(Date.UTC(2027, 0, 2 + Math.floor(i / 8), 3 + (i % 8), 30));
      bulkBookings.push({
        userId: facultyUser._id,
        resourceId: labResource._id,
        startTime: start,
        endTime: new Date(start.getTime() + 60 * 60 * 1000),
        purpose: `Batch session ${i + 1}`,
        status: 'pending',
      });
    }
    await Booking.insertMany(bulkBookings);

    const bulkRes = await fetch(`${baseUrl}/api/admin/bookings/export`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(bulkRes.status, 200);
    const bulkRows = parseCsv(await bulkRes.text());
    assert.equal(bulkRows.length, 26); // 1 header + 25 rows
  });
});
