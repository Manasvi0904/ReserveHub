import express from 'express';
import env from '../config/env.js';
import {
  forgotPassword,
  getMe,
  login,
  register,
  resetPassword,
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  createAuthLimiters,
  DEFAULT_FORGOT_PASSWORD_RATE_LIMIT,
  DEFAULT_LOGIN_RATE_LIMIT,
  DEFAULT_REGISTER_RATE_LIMIT,
  DEFAULT_RESET_PASSWORD_RATE_LIMIT,
} from '../middleware/rateLimitMiddleware.js';
import {
  validateForgotPassword,
  validateLogin,
  validateRegister,
  validateResetPassword,
} from '../validators/authValidator.js';

export const createAuthRouter = (rateLimitOptions = {}) => {
  const router = express.Router();
  const isTestEnv = env.nodeEnv === 'test';
  const defaultLoginLimit = isTestEnv ? 1000 : DEFAULT_LOGIN_RATE_LIMIT.limit;
  const defaultRegisterLimit = isTestEnv ? 1000 : DEFAULT_REGISTER_RATE_LIMIT.limit;
  const defaultForgotPasswordLimit = isTestEnv
    ? 1000
    : DEFAULT_FORGOT_PASSWORD_RATE_LIMIT.limit;
  const defaultResetPasswordLimit = isTestEnv
    ? 1000
    : DEFAULT_RESET_PASSWORD_RATE_LIMIT.limit;

  const { loginLimiter, registerLimiter, forgotPasswordLimiter, resetPasswordLimiter } =
    createAuthLimiters({
      loginLimit: rateLimitOptions.loginLimit ?? defaultLoginLimit,
      registerLimit: rateLimitOptions.registerLimit ?? defaultRegisterLimit,
      forgotPasswordLimit:
        rateLimitOptions.forgotPasswordLimit ?? defaultForgotPasswordLimit,
      resetPasswordLimit:
        rateLimitOptions.resetPasswordLimit ?? defaultResetPasswordLimit,
      windowMs: rateLimitOptions.windowMs,
    });

  router.post('/register', registerLimiter, validateRegister, register);
  router.post('/login', loginLimiter, validateLogin, login);
  router.post(
    '/forgot-password',
    forgotPasswordLimiter,
    validateForgotPassword,
    forgotPassword,
  );
  router.post(
    '/reset-password',
    resetPasswordLimiter,
    validateResetPassword,
    resetPassword,
  );
  router.get('/me', protect, getMe);

  return router;
};

export default createAuthRouter();
