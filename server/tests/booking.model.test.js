import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';

describe('Booking model schema validation', () => {
  const validUserId = new mongoose.Types.ObjectId();
  const validResourceId = new mongoose.Types.ObjectId();

  it('validates a valid booking with trimmed purpose and default status pending', async () => {
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: '  Department Robotics Seminar  ',
    });

    await booking.validate();

    assert.equal(booking.status, 'pending');
    assert.equal(booking.purpose, 'Department Robotics Seminar');
  });

  it('accepts all five valid booking statuses', async () => {
    for (const status of ['pending', 'approved', 'rejected', 'cancelled', 'completed']) {
      const booking = new Booking({
        userId: validUserId,
        resourceId: validResourceId,
        startTime: new Date('2026-12-15T10:00:00Z'),
        endTime: new Date('2026-12-15T11:00:00Z'),
        purpose: 'Faculty review session',
        status,
      });

      await booking.validate();
      assert.equal(booking.status, status);
    }
  });

  it('allows historical booking dates at the schema level', async () => {
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2020-01-15T10:00:00Z'),
      endTime: new Date('2020-01-15T11:00:00Z'),
      purpose: 'Archived placement workshop',
      status: 'completed',
    });

    await booking.validate();
    assert.equal(booking.status, 'completed');
  });

  it('rejects missing required fields including purpose', async () => {
    const booking = new Booking({});

    await assert.rejects(() => booking.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.userId);
      assert.ok(err.errors.resourceId);
      assert.ok(err.errors.startTime);
      assert.ok(err.errors.endTime);
      assert.ok(err.errors.purpose);
      return true;
    });
  });

  it('rejects whitespace-only purpose and purpose exceeding 500 characters', async () => {
    const blankPurpose = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: '   ',
    });

    await assert.rejects(() => blankPurpose.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.purpose);
      return true;
    });

    const maxPurpose = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: 'P'.repeat(500),
    });
    await maxPurpose.validate();

    const longPurpose = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: 'P'.repeat(501),
    });

    await assert.rejects(() => longPurpose.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.purpose);
      return true;
    });
  });

  it('rejects invalid ObjectId values for userId and resourceId', async () => {
    const badUser = new Booking({
      userId: 'not-an-object-id',
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: 'Lab slot',
    });

    await assert.rejects(() => badUser.validate(), (err) => {
      assert.equal(err.errors.userId.name, 'CastError');
      return true;
    });

    const badResource = new Booking({
      userId: validUserId,
      resourceId: '12345',
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: 'Lab slot',
    });

    await assert.rejects(() => badResource.validate(), (err) => {
      assert.equal(err.errors.resourceId.name, 'CastError');
      return true;
    });
  });

  it('rejects missing and invalid dates', async () => {
    const badStart = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: 'invalid-date',
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: 'Lab slot',
    });

    await assert.rejects(() => badStart.validate(), (err) => {
      assert.equal(err.errors.startTime.name, 'CastError');
      return true;
    });

    const badEnd = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('invalid'),
      purpose: 'Lab slot',
    });

    await assert.rejects(() => badEnd.validate(), (err) => {
      assert.equal(err.errors.endTime.name, 'CastError');
      return true;
    });
  });

  it('rejects equal startTime and endTime', async () => {
    const sameTime = new Date('2026-12-15T10:00:00Z');
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: sameTime,
      endTime: new Date(sameTime.getTime()),
      purpose: 'Lab slot',
    });

    await assert.rejects(() => booking.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.endTime);
      return true;
    });
  });

  it('rejects endTime before startTime', async () => {
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T12:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      purpose: 'Lab slot',
    });

    await assert.rejects(() => booking.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.endTime);
      return true;
    });
  });

  it('rejects legacy confirmed status and invalid booking statuses', async () => {
    for (const badStatus of ['confirmed', 'on-hold', 'unknown']) {
      const booking = new Booking({
        userId: validUserId,
        resourceId: validResourceId,
        startTime: new Date('2026-12-15T10:00:00Z'),
        endTime: new Date('2026-12-15T11:00:00Z'),
        purpose: 'Lab slot',
        status: badStatus,
      });

      await assert.rejects(() => booking.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.status);
        return true;
      });
    }
  });

  it('configures refs, default pending status, timestamps, and expected compound indexes', () => {
    assert.equal(Booking.schema.path('userId').options.ref, 'User');
    assert.equal(Booking.schema.path('resourceId').options.ref, 'Resource');
    assert.equal(Booking.schema.path('status').defaultValue, 'pending');
    assert.equal(Booking.schema.options.timestamps, true);
    assert.deepEqual(Booking.schema.indexes(), [
      [{ resourceId: 1, status: 1, startTime: 1, endTime: 1 }, {}],
      [{ userId: 1, startTime: -1 }, {}],
      [
        { resourceId: 1, startTime: 1 },
        {
          unique: true,
          partialFilterExpression: { status: 'approved' },
        },
      ],
      [
        { userId: 1, resourceId: 1, startTime: 1 },
        {
          unique: true,
          partialFilterExpression: { status: 'pending' },
        },
      ],
      [
        { resourceId: 1, slotStarts: 1 },
        {
          unique: true,
          partialFilterExpression: { status: 'approved', slotStarts: { $exists: true } },
        },
      ],
      [
        { userId: 1, resourceId: 1, slotStarts: 1 },
        {
          unique: true,
          partialFilterExpression: { status: 'pending', slotStarts: { $exists: true } },
        },
      ],
    ]);
  });
});
