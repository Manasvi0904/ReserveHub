import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import env from '../config/env.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';

const ALLOWED_ROLES = new Set(['club_head', 'faculty', 'admin']);

const extractBearerToken = (authHeader) => {
  if (typeof authHeader !== 'string') {
    return null;
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }

  return parts[1];
};

const formatAuthenticatedUser = (user) => ({
  _id: user._id,
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  approvalStatus: user.approvalStatus,
  ...(user.institutionalId ? { institutionalId: user.institutionalId } : {}),
  ...(user.department ? { department: user.department } : {}),
  ...(user.clubName ? { clubName: user.clubName } : {}),
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

/**
 * Verifies the Bearer JWT, loads the live user from MongoDB,
 * confirms the account is approved, and attaches req.user.
 */
export const protect = async (req, _res, next) => {
  try {
    const token = extractBearerToken(req.headers?.authorization);
    if (!token) {
      throw new AppError('Authentication token is missing or malformed', 401);
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtSecret, {
        algorithms: ['HS256'],
      });
    } catch (error) {
      if (error?.name === 'TokenExpiredError') {
        throw new AppError('Authentication token has expired', 401);
      }
      throw new AppError('Invalid authentication token', 401);
    }

    if (
      typeof decoded?.exp !== 'number' ||
      !Number.isFinite(decoded.exp) ||
      decoded.exp <= 0
    ) {
      throw new AppError('Invalid authentication token', 401);
    }

    if (typeof decoded?.sub !== 'string' || !mongoose.Types.ObjectId.isValid(decoded.sub)) {
      throw new AppError('Invalid authentication token', 401);
    }

    const user = await User.findById(decoded.sub).lean();
    if (!user) {
      throw new AppError('Authenticated user no longer exists', 401);
    }

    const currentTokenVersion =
      typeof user.tokenVersion === 'number' && Number.isInteger(user.tokenVersion)
        ? user.tokenVersion
        : 0;

    const tokenVersionMatches =
      decoded.tokenVersion === undefined
        ? currentTokenVersion === 0
        : Number.isInteger(decoded.tokenVersion) && decoded.tokenVersion === currentTokenVersion;

    if (!tokenVersionMatches) {
      throw new AppError('Session is no longer valid. Please log in again.', 401);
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

    req.user = formatAuthenticatedUser(user);
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Restricts access to authenticated users whose current database role
 * matches one of the permitted roles.
 *
 * @param {...string} roles
 */
export const authorizeRoles = (...roles) => {
  if (roles.length === 0 || roles.some((role) => !ALLOWED_ROLES.has(role))) {
    throw new Error('authorizeRoles requires one or more valid ReserveHub roles.');
  }

  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    if (req.user.approvalStatus !== 'approved') {
      return next(new AppError('Your account is not approved for access', 403));
    }

    if (!roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action', 403));
    }

    return next();
  };
};
