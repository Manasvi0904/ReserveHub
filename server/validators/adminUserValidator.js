import mongoose from 'mongoose';
import AppError from '../utils/AppError.js';

const ALLOWED_QUERY_KEYS = new Set(['approvalStatus', 'role']);
const ALLOWED_APPROVAL_STATUSES = new Set(['pending', 'approved', 'rejected']);
const ALLOWED_MANAGED_ROLES = new Set(['faculty', 'club_head']);

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const validateUserIdParam = (req, _res, next) => {
  const { id } = req.params || {};
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid user ID format', 400));
  }
  return next();
};

export const validateListUsersQuery = (req, _res, next) => {
  try {
    const query = req.query || {};

    for (const key of Object.keys(query)) {
      if (!ALLOWED_QUERY_KEYS.has(key)) {
        throw new AppError(`Unexpected query parameter: ${key}`, 400);
      }
    }

    const validatedQuery = {};

    if (query.approvalStatus !== undefined) {
      if (typeof query.approvalStatus !== 'string') {
        throw new AppError('approvalStatus must be a valid string', 400);
      }
      const approvalStatus = query.approvalStatus.trim();
      if (!ALLOWED_APPROVAL_STATUSES.has(approvalStatus)) {
        throw new AppError(
          'approvalStatus must be one of: pending, approved, rejected',
          400,
        );
      }
      validatedQuery.approvalStatus = approvalStatus;
    }

    if (query.role !== undefined) {
      if (typeof query.role !== 'string') {
        throw new AppError('role must be a valid string', 400);
      }
      const role = query.role.trim();
      if (!ALLOWED_MANAGED_ROLES.has(role)) {
        throw new AppError('role must be one of: faculty, club_head', 400);
      }
      validatedQuery.role = role;
    }

    req.validatedQuery = validatedQuery;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateApproveUser = (req, _res, next) => {
  try {
    if (req.body !== undefined) {
      if (!isPlainObject(req.body)) {
        throw new AppError('Request body must be a JSON object', 400);
      }
      if (Object.keys(req.body).length > 0) {
        throw new AppError('Unexpected request fields are not allowed', 400);
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};

export const validateRejectUser = (req, _res, next) => {
  try {
    if (req.body === undefined) {
      req.validatedBody = {};
      return next();
    }

    if (!isPlainObject(req.body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    for (const key of Object.keys(req.body)) {
      if (key !== 'rejectionReason') {
        throw new AppError('Unexpected request fields are not allowed', 400);
      }
    }

    const validatedBody = {};
    if (
      Object.hasOwn(req.body, 'rejectionReason') &&
      req.body.rejectionReason !== undefined
    ) {
      if (typeof req.body.rejectionReason !== 'string') {
        throw new AppError('Rejection reason must be a valid string', 400);
      }
      const trimmed = req.body.rejectionReason.trim();
      if (trimmed.length === 0) {
        throw new AppError('Rejection reason cannot be empty when provided', 400);
      }
      if (trimmed.length > 500) {
        throw new AppError('Rejection reason cannot exceed 500 characters', 400);
      }
      validatedBody.rejectionReason = trimmed;
    }

    req.validatedBody = validatedBody;
    return next();
  } catch (error) {
    return next(error);
  }
};
