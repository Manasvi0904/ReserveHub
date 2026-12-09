import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  quiet: true,
});

const DURATION_REGEX =
  /^(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks|y|yr|yrs|year|years)?$/i;

const failConfig = (message) => {
  console.error(`Environment configuration error: ${message}`);
  process.exit(1);
};

const parsePort = (rawPort) => {
  if (rawPort === undefined || rawPort.trim() === '') {
    return 5000;
  }

  const trimmed = rawPort.trim();
  if (!/^\d+$/.test(trimmed)) {
    failConfig('PORT must be an integer between 1 and 65535.');
  }

  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    failConfig('PORT must be an integer between 1 and 65535.');
  }

  return port;
};

const parseClientUrl = (rawClientUrl, nodeEnv) => {
  const isProduction = nodeEnv.toLowerCase() === 'production';

  if (typeof rawClientUrl !== 'string' || rawClientUrl.trim().length === 0) {
    if (isProduction) {
      failConfig('CLIENT_URL is required when NODE_ENV is production.');
    }
    return 'http://localhost:5173';
  }

  const trimmed = rawClientUrl.trim();
  if (trimmed === '*' || trimmed.includes('*')) {
    failConfig('CLIENT_URL must be an explicit HTTP or HTTPS origin and cannot contain wildcards.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    failConfig('CLIENT_URL must be a valid HTTP or HTTPS origin URL.');
  }

  const isHttpProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
  const hasOriginOnly =
    !parsed.username &&
    !parsed.password &&
    parsed.pathname === '/' &&
    !parsed.search &&
    !parsed.hash;

  if (!isHttpProtocol || !parsed.hostname || !hasOriginOnly) {
    failConfig('CLIENT_URL must be a valid HTTP or HTTPS origin without paths, queries, or credentials.');
  }

  return parsed.origin;
};

const parseJwtSecret = (rawSecret) => {
  if (typeof rawSecret !== 'string' || rawSecret.trim().length === 0) {
    failConfig('JWT_SECRET is required and must be a non-empty string.');
  }

  const trimmed = rawSecret.trim();
  if (Buffer.byteLength(trimmed, 'utf8') < 32) {
    failConfig('JWT_SECRET must be at least 32 bytes long.');
  }

  return trimmed;
};

const parseJwtExpiresIn = (rawExpiresIn) => {
  if (rawExpiresIn === undefined || rawExpiresIn.trim() === '') {
    return '1d';
  }

  const trimmed = rawExpiresIn.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      failConfig('JWT_EXPIRES_IN must be a positive duration (e.g. 15m, 1h, 1d, or seconds).');
    }
    return seconds;
  }

  const match = DURATION_REGEX.exec(trimmed);
  if (!match || !match[2]) {
    failConfig('JWT_EXPIRES_IN must be a positive duration (e.g. 15m, 1h, 1d, or seconds).');
  }

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    failConfig('JWT_EXPIRES_IN must be a positive duration (e.g. 15m, 1h, 1d, or seconds).');
  }

  return trimmed;
};

const rawMongoUri = process.env.MONGO_URI;
if (typeof rawMongoUri !== 'string' || rawMongoUri.trim().length === 0) {
  failConfig('MONGO_URI is required and must be a non-empty string.');
}

const rawNodeEnv = process.env.NODE_ENV;
const nodeEnv =
  typeof rawNodeEnv === 'string' && rawNodeEnv.trim().length > 0
    ? rawNodeEnv.trim()
    : 'development';

const env = Object.freeze({
  nodeEnv,
  port: parsePort(process.env.PORT),
  mongoUri: rawMongoUri.trim(),
  clientUrl: parseClientUrl(process.env.CLIENT_URL, nodeEnv),
  jwtSecret: parseJwtSecret(process.env.JWT_SECRET),
  jwtExpiresIn: parseJwtExpiresIn(process.env.JWT_EXPIRES_IN),
});

export default env;
