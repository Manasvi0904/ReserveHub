import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';
process.env.JWT_EXPIRES_IN = '1d';

const [
  { default: connectDB },
  { default: User },
  { default: Resource },
  { default: Booking },
  { backfillLegacyBookingSlotStarts },
] = await Promise.all([
  import('../config/db.js'),
  import('../models/User.js'),
  import('../models/Resource.js'),
  import('../models/Booking.js'),
  import('../services/bookingService.js'),
]);

const SYNTHETIC_HASH = '$2b$10$syntheticTestHashOnlyNotARealPassword00000000000000000';

describe('MongoDB integration on isolated test database', () => {
  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run integration tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Resource.deleteMany({}),
      Booking.deleteMany({}),
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState !== 0) {
      if (mongoose.connection.name === TEST_DB_NAME) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.connection.close();
    }
  });

  it('persists institutional and approval fields and excludes User password by default', async () => {
    const createdFaculty = await User.create({
      name: 'Dr. Kavita Rao',
      email: 'Kavita.Rao@College.EDU',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      institutionalId: 'FAC-201',
      department: 'Computer Science',
    });

    const createdClubHead = await User.create({
      name: 'Arjun Verma',
      email: 'arjun.verma@college.edu',
      password: SYNTHETIC_HASH,
      role: 'club_head',
      institutionalId: 'CLB-305',
      department: 'Mechanical Engineering',
      clubName: 'SAE Aero Club',
      approvalStatus: 'approved',
    });

    const foundFaculty = await User.findById(createdFaculty._id).lean();
    assert.equal(foundFaculty.email, 'kavita.rao@college.edu');
    assert.equal(foundFaculty.role, 'faculty');
    assert.equal(foundFaculty.approvalStatus, 'pending');
    assert.equal(foundFaculty.institutionalId, 'FAC-201');
    assert.equal(foundFaculty.department, 'Computer Science');
    assert.equal(foundFaculty.password, undefined);

    const foundClubHead = await User.findById(createdClubHead._id).lean();
    assert.equal(foundClubHead.role, 'club_head');
    assert.equal(foundClubHead.approvalStatus, 'approved');
    assert.equal(foundClubHead.clubName, 'SAE Aero Club');
    assert.equal(foundClubHead.password, undefined);

    const foundWithPassword = await User.findById(createdFaculty._id)
      .select('+password')
      .lean();
    assert.equal(foundWithPassword.password, SYNTHETIC_HASH);
  });

  it('persists Resource and Booking with purpose, pending status, and populated references', async () => {
    const user = await User.create({
      name: 'Club Lead One',
      email: 'clublead1@college.edu',
      password: SYNTHETIC_HASH,
      role: 'club_head',
      institutionalId: 'CLB-112',
      department: 'Information Technology',
      clubName: 'Open Source Society',
      approvalStatus: 'approved',
    });

    const resource = await Resource.create({
      name: 'AI Computing Laboratory',
      description: 'Dedicated integration test laboratory',
      category: 'laboratory',
      capacity: 40,
    });

    const booking = await Booking.create({
      userId: user._id,
      resourceId: resource._id,
      startTime: new Date('2026-12-20T09:00:00Z'),
      endTime: new Date('2026-12-20T10:00:00Z'),
      purpose: 'Open Source Hackathon Orientation',
    });

    const populated = await Booking.findById(booking._id)
      .populate('userId', 'name email role approvalStatus clubName')
      .populate('resourceId', 'name category capacity')
      .lean();

    assert.equal(populated.status, 'pending');
    assert.equal(populated.purpose, 'Open Source Hackathon Orientation');
    assert.equal(populated.userId.email, 'clublead1@college.edu');
    assert.equal(populated.userId.role, 'club_head');
    assert.equal(populated.userId.clubName, 'Open Source Society');
    assert.equal(populated.resourceId.name, 'AI Computing Laboratory');
    assert.equal(populated.resourceId.category, 'laboratory');
    assert.equal(populated.resourceId.capacity, 40);
  });

  it('creates expected indexes in MongoDB collections including User approvalStatus/role', async () => {
    const [userIndexes, resourceIndexes, bookingIndexes] = await Promise.all([
      User.collection.indexes(),
      Resource.collection.indexes(),
      Booking.collection.indexes(),
    ]);

    assert.ok(
      userIndexes.some((idx) => idx.key?.email === 1 && idx.unique === true),
      'Expected unique email index on users collection',
    );
    assert.ok(
      userIndexes.some((idx) => idx.key?.approvalStatus === 1 && idx.key?.role === 1),
      'Expected compound { approvalStatus: 1, role: 1 } index on users collection',
    );
    assert.ok(
      resourceIndexes.some((idx) => idx.key?.category === 1 && idx.key?.isActive === 1),
      'Expected compound { category: 1, isActive: 1 } index on resources collection',
    );
    assert.ok(
      bookingIndexes.some(
        (idx) =>
          idx.key?.resourceId === 1 &&
          idx.key?.status === 1 &&
          idx.key?.startTime === 1 &&
          idx.key?.endTime === 1,
      ),
      'Expected booking conflict query index on bookings collection',
    );
    assert.ok(
      bookingIndexes.some((idx) => idx.key?.userId === 1 && idx.key?.startTime === -1),
      'Expected booking history index on bookings collection',
    );
    assert.ok(
      bookingIndexes.some(
        (idx) =>
          idx.key?.resourceId === 1 &&
          idx.key?.startTime === 1 &&
          idx.unique === true &&
          idx.partialFilterExpression?.status === 'approved',
      ),
      'Expected partial unique index for approved bookings on bookings collection',
    );
    assert.ok(
      bookingIndexes.some(
        (idx) =>
          idx.key?.userId === 1 &&
          idx.key?.resourceId === 1 &&
          idx.key?.startTime === 1 &&
          idx.unique === true &&
          idx.partialFilterExpression?.status === 'pending',
      ),
      'Expected partial unique index for pending bookings on bookings collection',
    );
    assert.ok(
      bookingIndexes.some(
        (idx) =>
          idx.key?.resourceId === 1 &&
          idx.key?.slotStarts === 1 &&
          idx.unique === true &&
          idx.partialFilterExpression?.status === 'approved',
      ),
      'Expected multikey partial unique index for overlapping approved bookings',
    );
    assert.ok(
      bookingIndexes.some(
        (idx) =>
          idx.key?.userId === 1 &&
          idx.key?.resourceId === 1 &&
          idx.key?.slotStarts === 1 &&
          idx.unique === true &&
          idx.partialFilterExpression?.status === 'pending',
      ),
      'Expected multikey partial unique index for overlapping pending bookings',
    );
  });

  it('rejects duplicate approved and duplicate same-user pending bookings with code 11000', async () => {
    const [firstUser, secondUser, resource] = await Promise.all([
      User.create({
        name: 'Faculty One',
        email: 'faculty1@college.edu',
        password: SYNTHETIC_HASH,
        role: 'faculty',
        institutionalId: 'FAC-801',
        department: 'Computer Science',
        approvalStatus: 'approved',
      }),
      User.create({
        name: 'Faculty Two',
        email: 'faculty2@college.edu',
        password: SYNTHETIC_HASH,
        role: 'faculty',
        institutionalId: 'FAC-802',
        department: 'Mathematics',
        approvalStatus: 'approved',
      }),
      Resource.create({
        name: 'Conflict Guard Lab',
        description: 'Lab for testing partial unique index enforcement',
        category: 'laboratory',
        capacity: 25,
      }),
    ]);

    const startTime = new Date('2026-12-25T04:30:00.000Z');
    const endTime = new Date('2026-12-25T05:30:00.000Z');

    // Multiple different users may submit pending bookings for the same slot
    await Booking.create({
      userId: firstUser._id,
      resourceId: resource._id,
      startTime,
      endTime,
      purpose: 'First pending session',
      status: 'pending',
    });
    await Booking.create({
      userId: secondUser._id,
      resourceId: resource._id,
      startTime,
      endTime,
      purpose: 'Second pending session',
      status: 'pending',
    });

    // Same user duplicate pending booking for same resource/startTime -> 11000
    await assert.rejects(
      () =>
        Booking.create({
          userId: firstUser._id,
          resourceId: resource._id,
          startTime,
          endTime,
          purpose: 'Duplicate same-user pending session',
          status: 'pending',
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );

    await Booking.create({
      userId: firstUser._id,
      resourceId: resource._id,
      startTime,
      endTime,
      purpose: 'Approved primary session',
      status: 'approved',
    });

    await assert.rejects(
      () =>
        Booking.create({
          userId: secondUser._id,
          resourceId: resource._id,
          startTime,
          endTime,
          purpose: 'Conflicting approved session',
          status: 'approved',
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );

    // Partially overlapping multi-hour approved bookings (06:00-08:00Z vs 07:00-09:00Z) -> 11000 via slotStarts
    await Booking.create({
      userId: firstUser._id,
      resourceId: resource._id,
      startTime: new Date('2026-12-26T06:00:00.000Z'),
      endTime: new Date('2026-12-26T08:00:00.000Z'),
      purpose: 'Two-hour approved block',
      status: 'approved',
    });

    await assert.rejects(
      () =>
        Booking.create({
          userId: secondUser._id,
          resourceId: resource._id,
          startTime: new Date('2026-12-26T07:00:00.000Z'),
          endTime: new Date('2026-12-26T09:00:00.000Z'),
          purpose: 'Partially overlapping approved block',
          status: 'approved',
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );
  });

  it('rejects duplicate user email with MongoDB duplicate key error code 11000', async () => {
    await User.create({
      name: 'First Faculty',
      email: 'duplicate@college.edu',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      institutionalId: 'FAC-901',
      department: 'Physics',
    });

    await assert.rejects(
      () =>
        User.create({
          name: 'Second Faculty',
          email: 'DUPLICATE@college.edu',
          password: SYNTHETIC_HASH,
          role: 'faculty',
          institutionalId: 'FAC-902',
          department: 'Physics',
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );
  });

  it('backfills slotStarts idempotently on legacy bookings without breaking unique constraints', async () => {
    const [firstUser, secondUser, resource] = await Promise.all([
      User.create({
        name: 'Legacy Owner',
        email: 'legacy1@college.edu',
        password: SYNTHETIC_HASH,
        role: 'faculty',
        institutionalId: 'FAC-911',
        department: 'Computer Science',
        approvalStatus: 'approved',
      }),
      User.create({
        name: 'Concurrent Challenger',
        email: 'legacy2@college.edu',
        password: SYNTHETIC_HASH,
        role: 'club_head',
        institutionalId: 'CLB-912',
        department: 'Computer Science',
        clubName: 'Legacy Club',
        approvalStatus: 'approved',
      }),
      Resource.create({
        name: 'Legacy Seminar Room',
        description: 'Room for legacy booking migration testing',
        category: 'seminar-hall',
        capacity: 40,
      }),
    ]);

    const now = new Date();
    // Insert legacy single-hour documents without slotStarts directly via driver
    await Booking.collection.insertMany([
      {
        userId: firstUser._id,
        resourceId: resource._id,
        startTime: new Date('2026-12-27T04:30:00.000Z'), // 10:00 IST
        endTime: new Date('2026-12-27T05:30:00.000Z'), // 11:00 IST
        purpose: 'Legacy approved single slot',
        status: 'approved',
        createdAt: now,
        updatedAt: now,
      },
      {
        userId: firstUser._id,
        resourceId: resource._id,
        startTime: new Date('2026-12-27T07:30:00.000Z'), // 13:00 IST
        endTime: new Date('2026-12-27T08:30:00.000Z'), // 14:00 IST
        purpose: 'Legacy pending single slot',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const firstRun = await backfillLegacyBookingSlotStarts();
    assert.deepEqual(firstRun, { scanned: 2, updated: 2, skipped: 0 });

    const secondRun = await backfillLegacyBookingSlotStarts();
    assert.deepEqual(secondRun, { scanned: 0, updated: 0, skipped: 0 });

    // Backfilled legacy approved booking now blocks overlapping multi-hour approved insert via 11000
    await assert.rejects(
      () =>
        Booking.create({
          userId: secondUser._id,
          resourceId: resource._id,
          startTime: new Date('2026-12-27T03:30:00.000Z'), // 09:00 IST
          endTime: new Date('2026-12-27T05:30:00.000Z'), // 11:00 IST
          purpose: 'Overlapping multi-hour approved conflict',
          status: 'approved',
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );

    // Backfilled legacy pending booking blocks same-user overlapping pending multi-hour insert via 11000
    await assert.rejects(
      () =>
        Booking.create({
          userId: firstUser._id,
          resourceId: resource._id,
          startTime: new Date('2026-12-27T06:30:00.000Z'), // 12:00 IST
          endTime: new Date('2026-12-27T08:30:00.000Z'), // 14:00 IST
          purpose: 'Overlapping pending duplicate conflict',
          status: 'pending',
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );
  });
});
