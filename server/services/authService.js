import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';

const SALT_ROUNDS = 10;
const DUMMY_PASSWORD_HASH =
  '$2b$10$invalidDummyHashForTimingProtection00000000000000000000';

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
