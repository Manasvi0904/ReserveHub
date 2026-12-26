import mongoose from 'mongoose';
import AppError from '../utils/AppError.js';

const ALLOWED_LIST_QUERY_KEYS = new Set(['page', 'limit', 'unreadOnly']);
const MAX_LIMIT = 50;
const MAX_PAGE = 10000;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const requireSingleQueryString = (value, paramName) => {
  if (Array.isArray(value)) {
    throw new AppError(`Duplicate query parameter is not allowed: ${paramName}`, 400);
  }
  if (typeof value !== 'string') {
    throw new AppError(`${paramName} query parameter must be a string`, 400);
  }
  return value.trim();
};

const parseBoundedPositiveInt = (rawValue, paramName, maxValue = Number.MAX_SAFE_INTEGER) => {
  if (!/^\d+$/.test(rawValue)) {
    throw new AppError(`${paramName} must be a positive integer`, 400);
  }
  const parsed = Number.parseInt(rawValue, 10);
  if (parsed < 1 || parsed > maxValue) {
    throw new AppError(
      maxValue === Number.MAX_SAFE_INTEGER
        ? `${paramName} must be at least 1`
        : `${paramName} must be between 1 and ${maxValue}`,
      400,
    );
  }
  return parsed;
};

export const validateNotificationIdParam = (req, _res, next) => {
  const { id } = req.params || {};
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid notification ID format', 400));
  }
  return next();
};

export const validateListNotificationsQuery = (req, _res, next) => {
  try {
    const query = req.query || {};
    if (!isPlainObject(query)) {
      throw new AppError('Invalid query parameters', 400);
    }

    for (const key of Object.keys(query)) {
      if (!ALLOWED_LIST_QUERY_KEYS.has(key)) {
        throw new AppError(`Unexpected query parameter: ${key}`, 400);
      }
    }

    const validated = {
      page: 1,
      limit: 10,
      unreadOnly: false,
    };

    if (Object.hasOwn(query, 'page') && query.page !== undefined) {
      validated.page = parseBoundedPositiveInt(
        requireSingleQueryString(query.page, 'page'),
        'page',
        MAX_PAGE,
      );
    }

    if (Object.hasOwn(query, 'limit') && query.limit !== undefined) {
      validated.limit = parseBoundedPositiveInt(
        requireSingleQueryString(query.limit, 'limit'),
        'limit',
        MAX_LIMIT,
      );
    }

    if (Object.hasOwn(query, 'unreadOnly') && query.unreadOnly !== undefined) {
      const normalized = requireSingleQueryString(query.unreadOnly, 'unreadOnly').toLowerCase();
      if (normalized !== 'true' && normalized !== 'false') {
        throw new AppError('unreadOnly must be "true" or "false"', 400);
      }
      validated.unreadOnly = normalized === 'true';
    }

    req.validatedQuery = validated;
    next();
  } catch (error) {
    next(error);
  }
};
