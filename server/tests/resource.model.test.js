import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Resource from '../models/Resource.js';

describe('Resource model schema validation', () => {
  it('validates a valid resource with default isActive true', async () => {
    const resource = new Resource({
      name: '  Meeting Room A  ',
      description: '  Compact room with whiteboard.  ',
      category: 'meeting-room',
      capacity: 6,
    });

    await resource.validate();

    assert.equal(resource.name, 'Meeting Room A');
    assert.equal(resource.description, 'Compact room with whiteboard.');
    assert.equal(resource.isActive, true);
  });

  it('accepts all nine supported categories', async () => {
    const categories = [
      'meeting-room',
      'conference-room',
      'study-room',
      'laboratory',
      'seminar-hall',
      'auditorium',
      'classroom',
      'equipment',
      'other',
    ];

    for (const category of categories) {
      const resource = new Resource({
        name: `Resource ${category}`,
        description: 'Valid college resource description',
        category,
        capacity: 1,
      });
      await resource.validate();
    }
  });

  it('rejects missing required fields', async () => {
    const resource = new Resource({});

    await assert.rejects(() => resource.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.name);
      assert.ok(err.errors.description);
      assert.ok(err.errors.category);
      assert.ok(err.errors.capacity);
      return true;
    });
  });

  it('rejects invalid categories', async () => {
    const resource = new Resource({
      name: 'Sports Complex',
      description: 'Outdoor ground',
      category: 'sports-ground',
      capacity: 50,
    });

    await assert.rejects(() => resource.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.category);
      return true;
    });
  });

  it('rejects zero, negative, and fractional capacity values', async () => {
    for (const badCapacity of [0, -1, -10, 2.5, 0.5, 1.01]) {
      const resource = new Resource({
        name: 'Lab Room',
        description: 'Testing capacity constraints',
        category: 'laboratory',
        capacity: badCapacity,
      });

      await assert.rejects(() => resource.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.capacity);
        return true;
      });
    }
  });

  it('configures timestamps and category/isActive compound index without unique name', () => {
    assert.equal(Resource.schema.path('isActive').defaultValue, true);
    assert.equal(Resource.schema.options.timestamps, true);
    assert.equal(Boolean(Resource.schema.path('name').options.unique), false);
    assert.deepEqual(Resource.schema.indexes(), [[{ category: 1, isActive: 1 }, {}]]);
  });
});
