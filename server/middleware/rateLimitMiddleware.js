import { rateLimit } from 'express-rate-limit';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export const DEFAULT_LOGIN_RATE_LIMIT = Object.freeze({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
  message: 'Too many login attempts from this IP, please try again after 15 minutes.',
});

export const DEFAULT_REGISTER_RATE_LIMIT = Object.freeze({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 5,
  message: 'Too many registration attempts from this IP, please try again after 15 minutes.',
});

export const DEFAULT_FORGOT_PASSWORD_RATE_LIMIT = Object.freeze({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 5,
  message: 'Too many password reset requests from this IP, please try again after 15 minutes.',
});

export const DEFAULT_RESET_PASSWORD_RATE_LIMIT = Object.freeze({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
  message: 'Too many password reset attempts from this IP, please try again after 15 minutes.',
});

const createJsonRateLimiter = ({ windowMs, limit, message }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message,
      });
    },
  });

/**
 * Creates independent Express rate-limiting middleware for auth endpoints.
 *
 * @param {object} [options]
 * @param {number} [options.loginLimit]
 * @param {number} [options.registerLimit]
 * @param {number} [options.forgotPasswordLimit]
 * @param {number} [options.resetPasswordLimit]
 * @param {number} [options.windowMs]
 */
export const createAuthLimiters = ({
  loginLimit = DEFAULT_LOGIN_RATE_LIMIT.limit,
  registerLimit = DEFAULT_REGISTER_RATE_LIMIT.limit,
  forgotPasswordLimit = DEFAULT_FORGOT_PASSWORD_RATE_LIMIT.limit,
  resetPasswordLimit = DEFAULT_RESET_PASSWORD_RATE_LIMIT.limit,
  windowMs = FIFTEEN_MINUTES_MS,
} = {}) => ({
  loginLimiter: createJsonRateLimiter({
    windowMs,
    limit: loginLimit,
    message: DEFAULT_LOGIN_RATE_LIMIT.message,
  }),
  registerLimiter: createJsonRateLimiter({
    windowMs,
    limit: registerLimit,
    message: DEFAULT_REGISTER_RATE_LIMIT.message,
  }),
  forgotPasswordLimiter: createJsonRateLimiter({
    windowMs,
    limit: forgotPasswordLimit,
    message: DEFAULT_FORGOT_PASSWORD_RATE_LIMIT.message,
  }),
  resetPasswordLimiter: createJsonRateLimiter({
    windowMs,
    limit: resetPasswordLimit,
    message: DEFAULT_RESET_PASSWORD_RATE_LIMIT.message,
  }),
});
