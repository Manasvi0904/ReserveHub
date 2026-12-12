import mongoose from 'mongoose';
import { BOOKING_STATUSES } from '../models/Booking.js';
import AppError from '../utils/AppError.js';
import {
  getIstDateString,
  parseIstDateString,
  parseStrictIsoTimestamp,
  validateIstBookingRange,
} from '../utils/slotTime.js';

const ALLOWED_BOOKING_STATUSES = new Set(BOOKING_STATUSES);
const ALLOWED_CREATE_KEYS = new Set(['resourceId', 'startTime', 'endTime', 'purpose']);
const ALLOWED_ADMIN_LIST_QUERY_KEYS = new Set(['status', 'resourceId', 'userId']);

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

const rejectUnexpectedKeys = (obj, allowedKeys, buildMessage) => {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      throw new AppError(buildMessage(key), 400);
    }
  }
};

const validateObjectIdValue = (value, fieldLabel) => {
  if (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value.trim())) {
    throw new AppError(`Invalid ${fieldLabel} format`, 400);
  }
  return value.trim();
};

const validateStatusQueryValue = (rawValue) => {
  const status = requireSingleQueryString(rawValue, 'status');
  if (!ALLOWED_BOOKING_STATUSES.has(status)) {
    throw new AppError(
      `Status must be one of: ${BOOKING_STATUSES.join(', ')}`,
      400,
    );
  }
  return status;
};

export const validateBookingIdParam = (req, _res, next) => {
  const { id } = req.params || {};
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid booking ID format', 400));
  }
  return next();
};

export const validateAvailabilityQuery = (req, _res, next) => {
  try {
    const query = req.query || {};
    if (!isPlainObject(query)) {
      throw new AppError('Invalid query parameters', 400);
    }

    rejectUnexpectedKeys(
      query,
      new Set(['date']),
      (key) => `Unexpected query parameter: ${key}`,
    );

    if (!Object.hasOwn(query, 'date') || query.date === undefined) {
      throw new AppError('date query parameter is required (YYYY-MM-DD)', 400);
    }

    const rawDate = requireSingleQueryString(query.date, 'date');
    const date = parseIstDateString(rawDate);
    if (date < getIstDateString(new Date())) {
      throw new AppError('Cannot check availability for past dates', 400);
    }

    req.validatedQuery = { date };
    next();
  } catch (error) {
    next(error);
  }
};

export const validateCreateBooking = (req, _res, next) => {
  try {
    const body = req.body;
    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    rejectUnexpectedKeys(
      body,
      ALLOWED_CREATE_KEYS,
      () => 'Unexpected request fields are not allowed',
    );

    const resourceId = validateObjectIdValue(body.resourceId, 'resource ID');
    const startTime = parseStrictIsoTimestamp(body.startTime, 'startTime');
    const endTime = parseStrictIsoTimestamp(body.endTime, 'endTime');

    validateIstBookingRange(startTime, endTime);

    if (typeof body.purpose !== 'string') {
      throw new AppError('Booking purpose must be a valid string', 400);
    }
    const purpose = body.purpose.trim();
    if (purpose.length === 0) {
      throw new AppError('Booking purpose is required', 400);
    }
    if (purpose.length > 500) {
      throw new AppError('Booking purpose cannot exceed 500 characters', 400);
    }

    req.validatedBody = {
      resourceId,
      startTime,
      endTime,
      purpose,
    };
    next();
  } catch (error) {
    next(error);
  }
};

export const validateListMyBookingsQuery = (req, _res, next) => {
  try {
    const query = req.query || {};
    if (!isPlainObject(query)) {
      throw new AppError('Invalid query parameters', 400);
    }

    rejectUnexpectedKeys(
      query,
      new Set(['status']),
      (key) => `Unexpected query parameter: ${key}`,
    );

    const validatedQuery = {};
    if (Object.hasOwn(query, 'status') && query.status !== undefined) {
      validatedQuery.status = validateStatusQueryValue(query.status);
    }

    req.validatedQuery = validatedQuery;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateListAllBookingsQuery = (req, _res, next) => {
  try {
    const query = req.query || {};
    if (!isPlainObject(query)) {
      throw new AppError('Invalid query parameters', 400);
    }

    rejectUnexpectedKeys(
      query,
      ALLOWED_ADMIN_LIST_QUERY_KEYS,
      (key) => `Unexpected query parameter: ${key}`,
    );

    const validatedQuery = {};
    if (Object.hasOwn(query, 'status') && query.status !== undefined) {
      validatedQuery.status = validateStatusQueryValue(query.status);
    }
    if (Object.hasOwn(query, 'resourceId') && query.resourceId !== undefined) {
      validatedQuery.resourceId = validateObjectIdValue(
        requireSingleQueryString(query.resourceId, 'resourceId'),
        'resourceId',
      );
    }
    if (Object.hasOwn(query, 'userId') && query.userId !== undefined) {
      validatedQuery.userId = validateObjectIdValue(
        requireSingleQueryString(query.userId, 'userId'),
        'userId',
      );
    }

    req.validatedQuery = validatedQuery;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateReviewBooking = (req, _res, next) => {
  try {
    if (req.body === undefined) {
      req.validatedBody = {};
      return next();
    }

    if (!isPlainObject(req.body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    for (const key of Object.keys(req.body)) {
      if (key !== 'adminNote') {
        throw new AppError('Unexpected request fields are not allowed', 400);
      }
    }

    const validatedBody = {};
    if (Object.hasOwn(req.body, 'adminNote') && req.body.adminNote !== undefined) {
      if (typeof req.body.adminNote !== 'string') {
        throw new AppError('Admin note must be a valid string', 400);
      }
      const trimmed = req.body.adminNote.trim();
      if (trimmed.length === 0) {
        throw new AppError('Admin note cannot be empty when provided', 400);
      }
      if (trimmed.length > 500) {
        throw new AppError('Admin note cannot exceed 500 characters', 400);
      }
      validatedBody.adminNote = trimmed;
    }

    req.validatedBody = validatedBody;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const validateCancelBooking = (req, _res, next) => {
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
