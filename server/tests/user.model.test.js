import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import User from '../models/User.js';

const SYNTHETIC_HASH = '$2b$10$syntheticTestHashOnlyNotARealPassword00000000000000000';

describe('User model schema validation', () => {
  it('validates a valid user with default role and normalized fields', async () => {
    const user = new User({
      name: '  Alice Johnson  ',
      email: '  Alice.Johnson@Example.COM  ',
      password: SYNTHETIC_HASH,
    });

    await user.validate();

    assert.equal(user.name, 'Alice Johnson');
    assert.equal(user.email, 'alice.johnson@example.com');
    assert.equal(user.role, 'user');
  });

  it('accepts admin as a valid role', async () => {
    const admin = new User({
      name: 'Admin User',
      email: 'admin@example.com',
      password: SYNTHETIC_HASH,
      role: 'admin',
    });

    await admin.validate();
    assert.equal(admin.role, 'admin');
  });

  it('rejects missing required fields', async () => {
    const user = new User({});

    await assert.rejects(() => user.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.name);
      assert.ok(err.errors.email);
      assert.ok(err.errors.password);
      return true;
    });
  });

  it('rejects invalid name lengths', async () => {
    const shortName = new User({
      name: 'A',
      email: 'short@example.com',
      password: SYNTHETIC_HASH,
    });
    await assert.rejects(() => shortName.validate(), (err) => Boolean(err.errors.name));

    const longName = new User({
      name: 'A'.repeat(101),
      email: 'long@example.com',
      password: SYNTHETIC_HASH,
    });
    await assert.rejects(() => longName.validate(), (err) => Boolean(err.errors.name));
  });

  it('rejects invalid email formats', async () => {
    for (const badEmail of ['plainaddress', 'missing@domain', '@example.com', 'a b@example.com']) {
      const user = new User({
        name: 'Test User',
        email: badEmail,
        password: SYNTHETIC_HASH,
      });

      await assert.rejects(() => user.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.email);
        return true;
      });
    }
  });

  it('rejects unsupported roles', async () => {
    const user = new User({
      name: 'Test User',
      email: 'role@example.com',
      password: SYNTHETIC_HASH,
      role: 'superadmin',
    });

    await assert.rejects(() => user.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.role);
      return true;
    });
  });

  it('excludes password from queries by default and enables timestamps', () => {
    assert.equal(User.schema.path('password').options.select, false);
    assert.equal(User.schema.path('email').options.unique, true);
    assert.equal(User.schema.options.timestamps, true);
  });
});
