import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { sendPasswordResetEmail } from './emailService.js';
import { notifyAdminsOfNewRegistration } from './notificationService.js';

const SALT_ROUNDS = 10;
export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
export const FORGOT_PASSWORD_GENERIC_MESSAGE =
  'If an account with that email exists, a password reset link has been sent.';
const RESET_TOKEN_HEX_REGEX = /^[a-f0-9]{64}$/i;
const DUMMY_PASSWORD_HASH =
  '$2b$10$invalidDummyHashForTimingProtection00000000000000000000';

const FORGOT_PASSWORD_MIN_RESPONSE_MS = 200;

const hashResetToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const sanitizeDeliveryError = (error) => {
  const raw = typeof error?.message === 'string' ? error.message : 'SMTP delivery error';
  let sanitized = raw
    .replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@')
    .replace(/https?:\/\/[^\s]+/gi, '[redacted-url]')
    .replace(/\b[a-f0-9]{64}\b/gi, '[redacted-token]');
  if (env.smtp?.pass) {
    sanitized = sanitized.replaceAll(env.smtp.pass, '[redacted-secret]');
  }
  return sanitized;
};

const padForgotPasswordTiming = async (startedAt) => {
  if (env.nodeEnv === 'test') {
    return;
  }
  const remainingMs = FORGOT_PASSWORD_MIN_RESPONSE_MS - (Date.now() - startedAt);
  if (remainingMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, remainingMs));
  }
};

export const sanitizeUser = (user) => ({
  id: (user._id || user.id).toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  approvalStatus: user.approvalStatus,
  ...(user.institutionalId ? { institutionalId: user.institutionalId } : {}),
  ...(user.department ? { department: user.department } : {}),
  ...(user.clubName ? { clubName: user.clubName } : {}),
  createdAt: user.createdAt,
});

export const registerUser = async (payload) => {
  const email = payload.email.trim().toLowerCase();

  const existingUser = await User.findOne({ email }).select('_id').lean();
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(payload.password, SALT_ROUNDS);

  try {
    const createdUser = await User.create({
      name: payload.name,
      email,
      password: passwordHash,
      role: payload.role,
      approvalStatus: 'pending',
      institutionalId: payload.institutionalId,
      department: payload.department,
      ...(payload.role === 'club_head' ? { clubName: payload.clubName } : {}),
    });

    await notifyAdminsOfNewRegistration(createdUser);

    return sanitizeUser(createdUser);
  } catch (error) {
    const duplicateCode = error?.code ?? error?.cause?.code;
    if (duplicateCode === 11000) {
      throw new AppError('An account with this email already exists', 409);
    }
    throw error;
  }
};

export const loginUser = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+password');

  const passwordToCompare = user?.password || DUMMY_PASSWORD_HASH;
  const isPasswordValid = await bcrypt.compare(password, passwordToCompare);

  if (!user || !isPasswordValid) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.approvalStatus === 'pending') {
    throw new AppError('Your account is pending administrator approval', 403);
  }

  if (user.approvalStatus === 'rejected') {
    throw new AppError('Your account registration has been rejected', 403);
  }

  if (user.approvalStatus !== 'approved') {
    throw new AppError('Your account is not approved for access', 403);
  }

  const token = jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      tokenVersion:
        typeof user.tokenVersion === 'number' && Number.isInteger(user.tokenVersion)
          ? user.tokenVersion
          : 0,
    },
    env.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwtExpiresIn,
    },
  );

  return {
    token,
    user: sanitizeUser(user),
  };
};

export const requestPasswordReset = async ({ email }) => {
  const startedAt = Date.now();
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail })
    .select('_id name email')
    .lean();

  if (!user) {
    // Perform dummy hashing and response-time padding to reduce enumeration signals.
    hashResetToken(crypto.randomBytes(32).toString('hex'));
    await padForgotPasswordTiming(startedAt);
    return { message: FORGOT_PASSWORD_GENERIC_MESSAGE };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const resetPasswordTokenHash = hashResetToken(rawToken);
  const resetPasswordExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        resetPasswordTokenHash,
        resetPasswordExpiresAt,
      },
    },
  );

  const resetUrl = `${env.clientUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
    });
  } catch (error) {
    await User.updateOne(
      { _id: user._id, resetPasswordTokenHash },
      {
        $unset: {
          resetPasswordTokenHash: 1,
          resetPasswordExpiresAt: 1,
        },
      },
    );
    console.error('Password reset email delivery failed:', sanitizeDeliveryError(error));
  }

  await padForgotPasswordTiming(startedAt);
  return { message: FORGOT_PASSWORD_GENERIC_MESSAGE };
};

export const resetPasswordWithToken = async ({ token, password }) => {
  if (!RESET_TOKEN_HEX_REGEX.test(token)) {
    throw new AppError('Invalid or expired password reset token', 400);
  }

  const resetPasswordTokenHash = hashResetToken(token.toLowerCase());
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const now = new Date();

  const updatedUser = await User.findOneAndUpdate(
    {
      resetPasswordTokenHash,
      resetPasswordExpiresAt: { $gt: now },
    },
    {
      $set: {
        password: passwordHash,
      },
      $inc: {
        tokenVersion: 1,
      },
      $unset: {
        resetPasswordTokenHash: 1,
        resetPasswordExpiresAt: 1,
      },
    },
    { returnDocument: 'after' },
  )
    .select('_id')
    .lean();

  if (!updatedUser) {
    throw new AppError('Invalid or expired password reset token', 400);
  }

  return {
    message: 'Password has been reset successfully. You can now log in with your new password.',
  };
};
