import express from 'express';
import env from '../config/env.js';
import { getMe, login, register } from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  createAuthLimiters,
  DEFAULT_LOGIN_RATE_LIMIT,
  DEFAULT_REGISTER_RATE_LIMIT,
} from '../middleware/rateLimitMiddleware.js';
import { validateLogin, validateRegister } from '../validators/authValidator.js';

export const createAuthRouter = (rateLimitOptions = {}) => {
  const router = express.Router();
  const defaultLoginLimit =
    env.nodeEnv === 'test' ? 1000 : DEFAULT_LOGIN_RATE_LIMIT.limit;
  const defaultRegisterLimit =
    env.nodeEnv === 'test' ? 1000 : DEFAULT_REGISTER_RATE_LIMIT.limit;

  const { loginLimiter, registerLimiter } = createAuthLimiters({
    loginLimit: rateLimitOptions.loginLimit ?? defaultLoginLimit,
    registerLimit: rateLimitOptions.registerLimit ?? defaultRegisterLimit,
    windowMs: rateLimitOptions.windowMs,
  });

  router.post('/register', registerLimiter, validateRegister, register);
  router.post('/login', loginLimiter, validateLogin, login);
  router.get('/me', protect, getMe);

  return router;
};

export default createAuthRouter();
