import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

const VALID_BASE_ENV = {
  NODE_ENV: 'development',
  PORT: '5000',
  MONGO_URI: 'mongodb://127.0.0.1:27017/reservehub_test',
  CLIENT_URL: 'http://localhost:5173',
  JWT_SECRET: 'test-only-jwt-secret-key-at-least-32-bytes',
  JWT_EXPIRES_IN: '1d',
  SMTP_HOST: '',
  SMTP_PORT: '',
  SMTP_SECURE: '',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_FROM: '',
};

const loadEnvInChild = (overrides = {}) =>
  spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import env from './config/env.js'; console.log(JSON.stringify({ nodeEnv: env.nodeEnv, port: env.port, clientUrl: env.clientUrl, jwtExpiresIn: env.jwtExpiresIn, jwtSecretBytes: Buffer.byteLength(env.jwtSecret, 'utf8'), smtp: { host: env.smtp.host, port: env.smtp.port, secure: env.smtp.secure, isConfigured: env.smtp.isConfigured } }));",
    ],
    {
      cwd: process.cwd(),
      env: { ...process.env, ...VALID_BASE_ENV, ...overrides },
      encoding: 'utf8',
    },
  );

describe('Environment configuration validation', () => {
  it('accepts valid JWT_SECRET (>= 32 bytes) and defaults JWT_EXPIRES_IN to 1d', () => {
    const res = loadEnvInChild({ JWT_EXPIRES_IN: '' });

    assert.equal(res.status, 0);
    const parsed = JSON.parse(res.stdout.trim());
    assert.equal(parsed.jwtExpiresIn, '1d');
    assert.ok(parsed.jwtSecretBytes >= 32);
  });

  it('accepts valid positive JWT_EXPIRES_IN duration values and parses numeric strings as seconds', () => {
    for (const [input, expected] of [
      ['15m', '15m'],
      ['1h', '1h'],
      ['7d', '7d'],
      ['3600', 3600],
    ]) {
      const res = loadEnvInChild({ JWT_EXPIRES_IN: input });
      assert.equal(res.status, 0, `Expected ${input} to be accepted`);
      assert.equal(JSON.parse(res.stdout.trim()).jwtExpiresIn, expected);
    }
  });

  it('rejects missing, blank, or short (< 32 bytes) JWT_SECRET without exposing the value', () => {
    for (const badSecret of ['', '   ', 'short-secret-31-bytes-123456789']) {
      const res = loadEnvInChild({ JWT_SECRET: badSecret });
      assert.equal(res.status, 1);
      assert.match(res.stderr, /Environment configuration error: JWT_SECRET/);
      if (badSecret.trim()) {
        assert.equal(res.stderr.includes(badSecret.trim()), false);
      }
    }
  });

  it('rejects invalid or non-positive JWT_EXPIRES_IN values', () => {
    for (const badExpires of ['0', '0d', '-1h', 'abc', '10x', '1d 2h']) {
      const res = loadEnvInChild({ JWT_EXPIRES_IN: badExpires });
      assert.equal(res.status, 1, `Expected ${badExpires} to fail`);
      assert.match(res.stderr, /Environment configuration error: JWT_EXPIRES_IN/);
    }
  });

  it('continues enforcing production CLIENT_URL and MONGO_URI rules', () => {
    const missingClientUrl = loadEnvInChild({ NODE_ENV: 'production', CLIENT_URL: '' });
    assert.equal(missingClientUrl.status, 1);

    const missingMongo = loadEnvInChild({ MONGO_URI: '' });
    assert.equal(missingMongo.status, 1);
  });

  it('validates optional SMTP settings without exposing SMTP credentials', () => {
    const validSmtp = loadEnvInChild({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '465',
      SMTP_USER: 'mailer@college.edu',
      SMTP_PASS: 'super-secret-smtp-password',
      SMTP_FROM: 'ReserveHub <no-reply@college.edu>',
    });
    assert.equal(validSmtp.status, 0, validSmtp.stderr);
    const parsed = JSON.parse(validSmtp.stdout.trim());
    assert.equal(parsed.smtp.host, 'smtp.example.com');
    assert.equal(parsed.smtp.port, 465);
    assert.equal(parsed.smtp.secure, true);
    assert.equal(parsed.smtp.isConfigured, true);

    const badPort = loadEnvInChild({ SMTP_PORT: '99999' });
    assert.equal(badPort.status, 1);
    assert.match(badPort.stderr, /SMTP_PORT/);

    const unpairedUser = loadEnvInChild({
      SMTP_HOST: 'smtp.example.com',
      SMTP_USER: 'mailer@college.edu',
      SMTP_PASS: '',
    });
    assert.equal(unpairedUser.status, 1);
    assert.match(unpairedUser.stderr, /SMTP_USER and SMTP_PASS/);

    const badPassOnly = loadEnvInChild({
      SMTP_USER: '',
      SMTP_PASS: 'super-secret-smtp-password',
    });
    assert.equal(badPassOnly.status, 1);
    assert.equal(badPassOnly.stderr.includes('super-secret-smtp-password'), false);
  });
});
