import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  quiet: true,
});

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
});

export default env;
