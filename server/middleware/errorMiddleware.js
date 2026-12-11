import AppError from '../utils/AppError.js';

const formatValidationErrors = (errors = {}) =>
  Object.entries(errors).map(([field, err]) => ({
    field,
    message:
      err?.name === 'CastError'
        ? `Invalid value for ${field}`
        : err?.message || `Invalid value for ${field}`,
  }));

const getDuplicateFields = (err) => {
  const source = err?.keyPattern || err?.keyValue;
  return source && typeof source === 'object' ? Object.keys(source) : [];
};

const isMalformedJsonError = (err) =>
  err instanceof SyntaxError &&
  (err.type === 'entity.parse.failed' || err.status === 400) &&
  'body' in err;

const isPayloadTooLargeError = (err) =>
  err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413;

const sanitizeLogText = (value) =>
  typeof value === 'string'
    ? value.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@')
    : value;

/**
 * Handles requests that do not match any registered route.
 */
export const notFound = (req, _res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.path}`, 404));
};

/**
 * Centralized Express error-handling middleware.
 */
export const errorHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (isPayloadTooLargeError(err)) {
    return res.status(413).json({
      success: false,
      message: 'Request payload is too large',
    });
  }

  if (isMalformedJsonError(err)) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON request body',
    });
  }

  if (err?.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: formatValidationErrors(err.errors),
    });
  }

  if (err?.name === 'CastError') {
    const field = err.path || 'identifier';
    return res.status(400).json({
      success: false,
      message: `Invalid ${field} format`,
    });
  }

  const duplicateCode = err?.code ?? err?.cause?.code;
  if (duplicateCode === 11000) {
    const fields = getDuplicateFields(err);
    return res.status(409).json({
      success: false,
      message:
        fields.length > 0
          ? `Duplicate value for ${fields.join(', ')}`
          : 'Duplicate resource value',
      ...(fields.length > 0 && {
        errors: fields.map((field) => ({
          field,
          message: `${field} already exists`,
        })),
      }),
    });
  }

  if (err instanceof AppError || err?.isOperational) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    return res.status(statusCode).json({
      success: false,
      message: err.message,
    });
  }

  console.error('Unexpected server error:', {
    name: err?.name || 'Error',
    message: sanitizeLogText(err?.message || 'Unknown error'),
    ...(process.env.NODE_ENV !== 'production' && err?.stack
      ? { stack: sanitizeLogText(err.stack) }
      : {}),
  });

  return res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
};
