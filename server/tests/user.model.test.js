import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import User from '../models/User.js';

const SYNTHETIC_HASH = '$2b$10$syntheticTestHashOnlyNotARealPassword00000000000000000';

describe('User model schema validation', () => {
  it('validates a faculty user with normalized fields and default pending approvalStatus', async () => {
    const faculty = new User({
      name: '  Dr. Priya Nair  ',
      email: '  Priya.Nair@College.EDU  ',
      password: SYNTHETIC_HASH,
      role: 'faculty',
      institutionalId: '  FAC-1042  ',
      department: '  Computer Science  ',
    });

    await faculty.validate();

    assert.equal(faculty.name, 'Dr. Priya Nair');
    assert.equal(faculty.email, 'priya.nair@college.edu');
    assert.equal(faculty.role, 'faculty');
    assert.equal(faculty.approvalStatus, 'pending');
    assert.equal(faculty.institutionalId, 'FAC-1042');
    assert.equal(faculty.department, 'Computer Science');
    assert.equal(faculty.clubName, undefined);
  });

  it('validates a club_head user with required institutional fields and clubName', async () => {
    const clubHead = new User({
      name: 'Rohan Mehta',
      email: 'rohan.mehta@college.edu',
      password: SYNTHETIC_HASH,
      role: 'club_head',
      institutionalId: 'CLB-208',
      department: 'Electronics',
      clubName: '  Robotics Club  ',
    });

    await clubHead.validate();

    assert.equal(clubHead.role, 'club_head');
    assert.equal(clubHead.approvalStatus, 'pending');
    assert.equal(clubHead.clubName, 'Robotics Club');
  });

  it('validates an admin user without institutional fields', async () => {
    const admin = new User({
      name: 'College Admin',
      email: 'admin@college.edu',
      password: SYNTHETIC_HASH,
      role: 'admin',
    });

    await admin.validate();

    assert.equal(admin.role, 'admin');
    assert.equal(admin.approvalStatus, 'pending');
  });

  it('rejects missing required base fields including missing role', async () => {
    const user = new User({});

    await assert.rejects(() => user.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.name);
      assert.ok(err.errors.email);
      assert.ok(err.errors.password);
      assert.ok(err.errors.role);
      return true;
    });
  });

  it('rejects invalid and legacy user/student roles', async () => {
    for (const badRole of ['user', 'student', 'superadmin']) {
      const user = new User({
        name: 'Test User',
        email: 'role@college.edu',
        password: SYNTHETIC_HASH,
        role: badRole,
      });

      await assert.rejects(() => user.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.role);
        return true;
      });
    }
  });

  it('accepts valid approval statuses and rejects invalid approval statuses', async () => {
    for (const approvalStatus of ['pending', 'approved', 'rejected']) {
      const user = new User({
        name: 'Status User',
        email: `${approvalStatus}@college.edu`,
        password: SYNTHETIC_HASH,
        role: 'faculty',
        institutionalId: 'FAC-100',
        department: 'Mathematics',
        approvalStatus,
      });
      await user.validate();
      assert.equal(user.approvalStatus, approvalStatus);
    }

    for (const badStatus of ['verified', 'active', 'confirmed']) {
      const user = new User({
        name: 'Status User',
        email: 'badstatus@college.edu',
        password: SYNTHETIC_HASH,
        role: 'faculty',
        institutionalId: 'FAC-100',
        department: 'Mathematics',
        approvalStatus: badStatus,
      });

      await assert.rejects(() => user.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.approvalStatus);
        return true;
      });
    }
  });

  it('requires institutionalId and department for faculty and club_head', async () => {
    for (const role of ['faculty', 'club_head']) {
      const missingInfo = new User({
        name: 'Missing Info',
        email: `${role}@college.edu`,
        password: SYNTHETIC_HASH,
        role,
        institutionalId: '   ',
        department: '   ',
        ...(role === 'club_head' ? { clubName: 'Coding Club' } : {}),
      });

      await assert.rejects(() => missingInfo.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.institutionalId);
        assert.ok(err.errors.department);
        return true;
      });
    }
  });

  it('requires clubName for club_head only', async () => {
    const missingClubName = new User({
      name: 'Club Head',
      email: 'club@college.edu',
      password: SYNTHETIC_HASH,
      role: 'club_head',
      institutionalId: 'CLB-101',
      department: 'Computer Science',
      clubName: '   ',
    });

    await assert.rejects(() => missingClubName.validate(), (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors.clubName);
      return true;
    });
  });

  it('rejects invalid name lengths and invalid email formats', async () => {
    const shortName = new User({
      name: 'A',
      email: 'short@college.edu',
      password: SYNTHETIC_HASH,
      role: 'admin',
    });
    await assert.rejects(() => shortName.validate(), (err) => Boolean(err.errors.name));

    const longName = new User({
      name: 'A'.repeat(101),
      email: 'long@college.edu',
      password: SYNTHETIC_HASH,
      role: 'admin',
    });
    await assert.rejects(() => longName.validate(), (err) => Boolean(err.errors.name));

    for (const badEmail of ['plainaddress', 'missing@domain', '@college.edu', 'a b@college.edu']) {
      const user = new User({
        name: 'Test User',
        email: badEmail,
        password: SYNTHETIC_HASH,
        role: 'admin',
      });

      await assert.rejects(() => user.validate(), (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.email);
        return true;
      });
    }
  });

  it('excludes password by default and configures role/index/timestamps metadata', () => {
    assert.equal(User.schema.path('password').options.select, false);
    assert.equal(User.schema.path('email').options.unique, true);
    assert.equal(User.schema.path('role').defaultValue, undefined);
    assert.equal(User.schema.path('approvalStatus').defaultValue, 'pending');
    assert.equal(User.schema.options.timestamps, true);
    assert.deepEqual(User.schema.indexes(), [
      [{ email: 1 }, { unique: true }],
      [{ approvalStatus: 1, role: 1 }, {}],
    ]);
  });
});
