import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;

const [
  { default: connectDB },
  { default: User },
  { default: Resource },
  { default: Booking },
] = await Promise.all([
  import('../config/db.js'),
  import('../models/User.js'),
  import('../models/Resource.js'),
  import('../models/Booking.js'),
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

  it('persists documents and excludes User password from queries by default', async () => {
    const createdUser = await User.create({
      name: 'Integration User',
      email: 'Integration.User@Example.COM',
      password: SYNTHETIC_HASH,
    });

    const foundDefault = await User.findById(createdUser._id).lean();
    assert.equal(foundDefault.email, 'integration.user@example.com');
    assert.equal(foundDefault.password, undefined);

    const foundWithPassword = await User.findById(createdUser._id).select('+password').lean();
    assert.equal(foundWithPassword.password, SYNTHETIC_HASH);
  });

  it('persists Resource and Booking with populated references', async () => {
    const user = await User.create({
      name: 'Booker One',
      email: 'booker1@example.com',
      password: SYNTHETIC_HASH,
    });

    const resource = await Resource.create({
      name: 'Test Conference Room',
      description: 'Dedicated integration test room',
      category: 'conference-room',
      capacity: 12,
    });

    const booking = await Booking.create({
      userId: user._id,
      resourceId: resource._id,
      startTime: new Date('2026-12-20T09:00:00Z'),
      endTime: new Date('2026-12-20T10:00:00Z'),
    });

    const populated = await Booking.findById(booking._id)
      .populate('userId', 'name email role')
      .populate('resourceId', 'name category capacity')
      .lean();

    assert.equal(populated.status, 'confirmed');
    assert.equal(populated.userId.email, 'booker1@example.com');
    assert.equal(populated.resourceId.name, 'Test Conference Room');
    assert.equal(populated.resourceId.capacity, 12);
  });

  it('creates expected indexes in MongoDB collections', async () => {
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
  });

  it('rejects duplicate user email with MongoDB duplicate key error code 11000', async () => {
    await User.create({
      name: 'First User',
      email: 'duplicate@example.com',
      password: SYNTHETIC_HASH,
    });

    await assert.rejects(
      () =>
        User.create({
          name: 'Second User',
          email: 'DUPLICATE@example.com',
          password: SYNTHETIC_HASH,
        }),
      (err) => {
        assert.equal(err.code, 11000);
        return true;
      },
    );
  });
});
