import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const TEST_DB_NAME = 'reservehub_test';
const TEST_MONGO_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = TEST_MONGO_URI;
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-bytes';
process.env.JWT_EXPIRES_IN = '1d';

const [{ default: connectDB }, { default: User }] = await Promise.all([
  import('../config/db.js'),
  import('../models/User.js'),
]);

const runSeedAdmin = (adminEnv = {}) =>
  spawnSync(process.execPath, ['scripts/seedAdmin.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      MONGO_URI: TEST_MONGO_URI,
      CLIENT_URL: 'http://localhost:5173',
      JWT_SECRET: 'test-only-jwt-secret-key-at-least-32-bytes',
      JWT_EXPIRES_IN: '1d',
      ...adminEnv,
    },
    encoding: 'utf8',
  });

describe('Initial admin provisioning script (seedAdmin.js)', () => {
  before(async () => {
    await connectDB();

    if (mongoose.connection.name !== TEST_DB_NAME) {
      throw new Error(
        `Refusing to run seedAdmin tests on non-test database: ${mongoose.connection.name}`,
      );
    }

    await mongoose.connection.dropDatabase();
    await User.init();
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  after(async () => {
    if (mongoose.connection.readyState !== 0) {
      if (mongoose.connection.name === TEST_DB_NAME) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.connection.close();
    }
  });

  it('creates an approved admin user with hashed password without logging secrets', async () => {
    const adminPass = 'InitialAdminPass123!';
    const res = runSeedAdmin({
      ADMIN_NAME: '  ReserveHub Admin  ',
      ADMIN_EMAIL: '  Admin@College.EDU  ',
      ADMIN_PASSWORD: adminPass,
    });

    assert.equal(res.status, 0);
    assert.equal(res.stdout.includes(adminPass), false);
    assert.equal(res.stderr.includes(adminPass), false);

    const admin = await User.findOne({ email: 'admin@college.edu' }).select('+password').lean();
    assert.ok(admin);
    assert.equal(admin.name, 'ReserveHub Admin');
    assert.equal(admin.role, 'admin');
    assert.equal(admin.approvalStatus, 'approved');
    assert.notEqual(admin.password, adminPass);
    assert.equal(await bcrypt.compare(adminPass, admin.password), true);
  });

  it('is idempotent and skips without overwriting when an approved admin already exists', async () => {
    const firstPass = 'OriginalAdminPass123!';
    const first = runSeedAdmin({
      ADMIN_NAME: 'Original Admin',
      ADMIN_EMAIL: 'admin@college.edu',
      ADMIN_PASSWORD: firstPass,
    });
    assert.equal(first.status, 0);

    const beforeDoc = await User.findOne({ email: 'admin@college.edu' }).select('+password').lean();

    const secondPass = 'DifferentNewPass456!';
    const second = runSeedAdmin({
      ADMIN_NAME: 'Changed Name',
      ADMIN_EMAIL: 'ADMIN@college.edu',
      ADMIN_PASSWORD: secondPass,
    });
    assert.equal(second.status, 0);
    assert.match(second.stdout, /skipping/i);

    const afterDoc = await User.findOne({ email: 'admin@college.edu' }).select('+password').lean();
    assert.equal(afterDoc.name, 'Original Admin');
    assert.equal(afterDoc.password, beforeDoc.password);
    assert.equal(await bcrypt.compare(firstPass, afterDoc.password), true);
    assert.equal(await User.countDocuments(), 1);
  });

  it('refuses to promote an existing non-admin account or reactivate a non-approved admin', async () => {
    const facultyHash = await bcrypt.hash('FacultySecret123!', 10);
    await User.create({
      name: 'Existing Faculty',
      email: 'faculty@college.edu',
      password: facultyHash,
      role: 'faculty',
      approvalStatus: 'approved',
      institutionalId: 'FAC-100',
      department: 'CSE',
    });

    const promoteAttempt = runSeedAdmin({
      ADMIN_NAME: 'Promote Attempt',
      ADMIN_EMAIL: 'faculty@college.edu',
      ADMIN_PASSWORD: 'NewPassword123!',
    });
    assert.equal(promoteAttempt.status, 1);
    assert.match(promoteAttempt.stderr, /refusing to promote/i);

    const unchangedFaculty = await User.findOne({ email: 'faculty@college.edu' }).select('+password').lean();
    assert.equal(unchangedFaculty.role, 'faculty');
    assert.equal(unchangedFaculty.password, facultyHash);

    const rejectedHash = await bcrypt.hash('RejectedSecret123!', 10);
    await User.create({
      name: 'Rejected Admin',
      email: 'rejected.admin@college.edu',
      password: rejectedHash,
      role: 'admin',
      approvalStatus: 'rejected',
    });

    const reactivateAttempt = runSeedAdmin({
      ADMIN_NAME: 'Reactivate Attempt',
      ADMIN_EMAIL: 'rejected.admin@college.edu',
      ADMIN_PASSWORD: 'NewPassword123!',
    });
    assert.equal(reactivateAttempt.status, 1);
    assert.match(reactivateAttempt.stderr, /refusing to reactivate/i);

    const unchangedAdmin = await User.findOne({ email: 'rejected.admin@college.edu' }).lean();
    assert.equal(unchangedAdmin.approvalStatus, 'rejected');
  });

  it('rejects missing or invalid admin environment credentials without creating records', async () => {
    const cases = [
      { ADMIN_NAME: '', ADMIN_EMAIL: 'admin@college.edu', ADMIN_PASSWORD: 'ValidPassword123!' },
      { ADMIN_NAME: 'A', ADMIN_EMAIL: 'admin@college.edu', ADMIN_PASSWORD: 'ValidPassword123!' },
      { ADMIN_NAME: 'Admin', ADMIN_EMAIL: 'invalid-email', ADMIN_PASSWORD: 'ValidPassword123!' },
      { ADMIN_NAME: 'Admin', ADMIN_EMAIL: 'admin@college.edu', ADMIN_PASSWORD: 'short' },
      { ADMIN_NAME: 'Admin', ADMIN_EMAIL: 'admin@college.edu', ADMIN_PASSWORD: 'a'.repeat(73) },
    ];

    for (const envCase of cases) {
      const res = runSeedAdmin(envCase);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /Admin provisioning configuration error:/);
      if (envCase.ADMIN_PASSWORD) {
        assert.equal(res.stderr.includes(envCase.ADMIN_PASSWORD), false);
      }
    }

    assert.equal(await User.countDocuments(), 0);
  });
});
