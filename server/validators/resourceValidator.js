import mongoose from 'mongoose';
import { RESOURCE_CATEGORIES } from '../models/Resource.js';
import AppError from '../utils/AppError.js';

const ALLOWED_CATEGORIES = new Set(RESOURCE_CATEGORIES);
const ALLOWED_QUERY_KEYS = new Set(['category', 'isActive']);
const ALLOWED_CREATE_KEYS = new Set([
  'name',
  'description',
  'category',
  'capacity',
  'isActive',
]);
const ALLOWED_UPDATE_KEYS = new Set(['name', 'description', 'category', 'capacity']);

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const rejectUnexpectedKeys = (obj, allowedKeys, message) => {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      throw new AppError(message(key), 400);
    }
  }
};

const validateName = (value) => {
  if (typeof value !== 'string') {
    throw new AppError('Resource name must be a valid string', 400);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new AppError('Resource name is required', 400);
  }
  if (trimmed.length < 2) {
    throw new AppError('Resource name must be at least 2 characters long', 400);
  }
  if (trimmed.length > 100) {
    throw new AppError('Resource name cannot exceed 100 characters', 400);
  }
  return trimmed;
};

const validateDescription = (value) => {
  if (typeof value !== 'string') {
    throw new AppError('Description must be a valid string', 400);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new AppError('Description is required', 400);
  }
  if (trimmed.length > 500) {
    throw new AppError('Description cannot exceed 500 characters', 400);
  }
  return trimmed;
};

const validateCategory = (value) => {
  if (typeof value !== 'string') {
    throw new AppError('Category must be a valid string', 400);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new AppError('Category is required', 400);
  }
  if (!ALLOWED_CATEGORIES.has(trimmed)) {
    throw new AppError(`Category must be one of: ${RESOURCE_CATEGORIES.join(', ')}`, 400);
  }
  return trimmed;
};

const validateCapacity = (value) => {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new AppError('Capacity must be an integer', 400);
  }
  if (value < 1) {
    throw new AppError('Capacity must be at least 1', 400);
  }
  return value;
};

const validateBooleanField = (value, fieldName) => {
  if (typeof value !== 'boolean') {
    throw new AppError(`${fieldName} must be a boolean`, 400);
  }
  return value;
};

const requireSingleQueryString = (value, paramName) => {
  if (Array.isArray(value)) {
    throw new AppError(`Duplicate query parameter is not allowed: ${paramName}`, 400);
  }
  if (typeof value !== 'string') {
    throw new AppError(`${paramName} query parameter must be a string`, 400);
  }
  return value.trim();
};

export const validateResourceIdParam = (req, _res, next) => {
  const { id } = req.params || {};
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError('Invalid resource ID format', 400));
  }
  return next();
};

export const validateListResourcesQuery = (req, _res, next) => {
  try {
    const query = req.query || {};
    if (!isPlainObject(query)) {
      throw new AppError('Invalid query parameters', 400);
    }

    rejectUnexpectedKeys(
      query,
      ALLOWED_QUERY_KEYS,
      (key) => `Unexpected query parameter: ${key}`,
    );

    const validatedQuery = {};

    if (Object.hasOwn(query, 'category') && query.category !== undefined) {
      validatedQuery.category = validateCategory(
        requireSingleQueryString(query.category, 'category'),
      );
    }

    if (Object.hasOwn(query, 'isActive') && query.isActive !== undefined) {
      const rawIsActive = requireSingleQueryString(query.isActive, 'isActive');
      if (rawIsActive !== 'true' && rawIsActive !== 'false') {
        throw new AppError('isActive query parameter must be either true or false', 400);
      }
      if (req.user?.role !== 'admin') {
        throw new AppError('Only administrators can filter resources by active status', 403);
      }
      validatedQuery.isActive = rawIsActive === 'true';
    }

    req.validatedQuery = validatedQuery;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateCreateResource = (req, _res, next) => {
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

    const validatedBody = {
      name: validateName(body.name),
      description: validateDescription(body.description),
      category: validateCategory(body.category),
      capacity: validateCapacity(body.capacity),
    };

    if (Object.hasOwn(body, 'isActive') && body.isActive !== undefined) {
      validatedBody.isActive = validateBooleanField(body.isActive, 'isActive');
    }

    req.validatedBody = validatedBody;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateUpdateResource = (req, _res, next) => {
  try {
    const body = req.body;
    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    if (Object.hasOwn(body, 'isActive') && body.isActive !== undefined) {
      throw new AppError(
        'Resource active status must be updated via PATCH /api/resources/:id/status',
        400,
      );
    }

    rejectUnexpectedKeys(
      body,
      ALLOWED_UPDATE_KEYS,
      () => 'Unexpected request fields are not allowed',
    );

    const validatedBody = {};

    if (Object.hasOwn(body, 'name') && body.name !== undefined) {
      validatedBody.name = validateName(body.name);
    }
    if (Object.hasOwn(body, 'description') && body.description !== undefined) {
      validatedBody.description = validateDescription(body.description);
    }
    if (Object.hasOwn(body, 'category') && body.category !== undefined) {
      validatedBody.category = validateCategory(body.category);
    }
    if (Object.hasOwn(body, 'capacity') && body.capacity !== undefined) {
      validatedBody.capacity = validateCapacity(body.capacity);
    }

    if (Object.keys(validatedBody).length === 0) {
      throw new AppError(
        'At least one updatable field (name, description, category, capacity) is required',
        400,
      );
    }

    req.validatedBody = validatedBody;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateUpdateResourceStatus = (req, _res, next) => {
  try {
    const body = req.body;
    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    for (const key of Object.keys(body)) {
      if (key !== 'isActive') {
        throw new AppError('Unexpected request fields are not allowed', 400);
      }
    }

    if (!Object.hasOwn(body, 'isActive') || body.isActive === undefined) {
      throw new AppError('isActive is required', 400);
    }

    req.validatedBody = {
      isActive: validateBooleanField(body.isActive, 'isActive'),
    };
    next();
  } catch (error) {
    next(error);
  }
};
