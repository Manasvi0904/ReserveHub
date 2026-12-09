import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';

describe('Booking model schema validation', () => {
  const validUserId = new mongoose.Types.ObjectId();
  const validResourceId = new mongoose.Types.ObjectId();

  it('validates a valid booking with default status confirmed', async () => {
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
    });

    await booking.validate();

    assert.equal(booking.status, 'confirmed');
  });

  it('allows historical booking dates at the schema level', async () => {
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2020-01-15T10:00:00Z'),
      endTime: new Date('2020-01-15T11:00:00Z'),
      status: 'completed',
    });

    await booking.validate();
    assert.equal(booking.status, 'completed');
  });

  it('rejects missing required fields', async () => {
    const booking = new Booking({});

    await assert.rejects(() => booking.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.userId);
      assert.ok(err.errors.resourceId);
      assert.ok(err.errors.startTime);
      assert.ok(err.errors.endTime);
      return true;
    });
  });

  it('rejects invalid ObjectId values for userId and resourceId', async () => {
    const badUser = new Booking({
      userId: 'not-an-object-id',
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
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
    });

    await assert.rejects(() => booking.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.endTime);
      return true;
    });
  });

  it('rejects invalid booking status', async () => {
    const booking = new Booking({
      userId: validUserId,
      resourceId: validResourceId,
      startTime: new Date('2026-12-15T10:00:00Z'),
      endTime: new Date('2026-12-15T11:00:00Z'),
      status: 'pending',
    });

    await assert.rejects(() => booking.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.status);
      return true;
    });
  });

  it('configures refs, timestamps, and expected compound indexes', () => {
    assert.equal(Booking.schema.path('userId').options.ref, 'User');
    assert.equal(Booking.schema.path('resourceId').options.ref, 'Resource');
    assert.equal(Booking.schema.path('status').defaultValue, 'confirmed');
    assert.equal(Booking.schema.options.timestamps, true);
    assert.deepEqual(Booking.schema.indexes(), [
      [{ resourceId: 1, status: 1, startTime: 1, endTime: 1 }, {}],
      [{ userId: 1, startTime: -1 }, {}],
    ]);
  });
});
