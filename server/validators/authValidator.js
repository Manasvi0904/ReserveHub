import AppError from '../utils/AppError.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PUBLIC_REGISTER_ROLES = new Set(['faculty', 'club_head']);
const RESTRICTED_ADMIN_FIELDS = [
  'approvalStatus',
  'reviewedBy',
  'reviewedAt',
  'rejectionReason',
];

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const requireNonEmptyString = (value, fieldLabel, maxLength) => {
  if (typeof value !== 'string') {
    throw new AppError(`${fieldLabel} must be a valid string`, 400);
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new AppError(`${fieldLabel} is required`, 400);
  }

  if (maxLength && trimmed.length > maxLength) {
    throw new AppError(`${fieldLabel} cannot exceed ${maxLength} characters`, 400);
  }

  return trimmed;
};

const validateNormalizedEmail = (rawEmail) => {
  const email = requireNonEmptyString(rawEmail, 'Email').toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError('Please provide a valid email address', 400);
  }
  return email;
};

const validatePasswordPolicy = (rawPassword) => {
  if (typeof rawPassword !== 'string' || rawPassword.length === 0) {
    throw new AppError('Password is required', 400);
  }

  if (rawPassword.length < 8) {
    throw new AppError('Password must be at least 8 characters long', 400);
  }

  if (Buffer.byteLength(rawPassword, 'utf8') > 72) {
    throw new AppError('Password cannot exceed 72 UTF-8 bytes', 400);
  }

  return rawPassword;
};

export const validateRegister = (req, _res, next) => {
  try {
    const body = req.body;

    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    for (const field of RESTRICTED_ADMIN_FIELDS) {
      if (Object.hasOwn(body, field) && body[field] !== undefined) {
        throw new AppError('Administrative fields cannot be assigned during registration', 403);
      }
    }

    if (typeof body.role !== 'string' || body.role.trim().length === 0) {
      throw new AppError('Role is required', 400);
    }

    const role = body.role.trim();
    if (role === 'admin') {
      throw new AppError('Public administrator registration is not permitted', 403);
    }

    if (!PUBLIC_REGISTER_ROLES.has(role)) {
      throw new AppError('Role must be either faculty or club_head', 400);
    }

    const name = requireNonEmptyString(body.name, 'Name', 100);
    if (name.length < 2) {
      throw new AppError('Name must be at least 2 characters long', 400);
    }

    const email = validateNormalizedEmail(body.email);
    const password = validatePasswordPolicy(body.password);

    const institutionalId = requireNonEmptyString(
      body.institutionalId,
      'Institutional ID',
      50,
    );
    const department = requireNonEmptyString(body.department, 'Department', 100);

    const validated = {
      name,
      email,
      password,
      role,
      institutionalId,
      department,
    };

    if (role === 'club_head') {
      validated.clubName = requireNonEmptyString(body.clubName, 'Club name', 100);
    }

    req.validatedBody = validated;
    next();
  } catch (error) {
    next(error);
  }
};

export const validateLogin = (req, _res, next) => {
  try {
    const body = req.body;

    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    const email = validateNormalizedEmail(body.email);

    if (typeof body.password !== 'string' || body.password.length === 0) {
      throw new AppError('Password is required', 400);
    }

    req.validatedBody = {
      email,
      password: body.password,
    };
    next();
  } catch (error) {
    next(error);
  }
};

const ALLOWED_FORGOT_PASSWORD_KEYS = new Set(['email']);
const ALLOWED_RESET_PASSWORD_KEYS = new Set(['token', 'password']);

export const validateForgotPassword = (req, _res, next) => {
  try {
    const body = req.body;

    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    for (const key of Object.keys(body)) {
      if (!ALLOWED_FORGOT_PASSWORD_KEYS.has(key)) {
        throw new AppError('Unexpected request fields are not allowed', 400);
      }
    }

    const email = validateNormalizedEmail(body.email);

    req.validatedBody = { email };
    next();
  } catch (error) {
    next(error);
  }
};

export const validateResetPassword = (req, _res, next) => {
  try {
    const body = req.body;

    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }

    for (const field of RESTRICTED_ADMIN_FIELDS) {
      if (Object.hasOwn(body, field) && body[field] !== undefined) {
        throw new AppError('Administrative fields cannot be assigned during password reset', 403);
      }
    }

    for (const key of Object.keys(body)) {
      if (!ALLOWED_RESET_PASSWORD_KEYS.has(key)) {
        throw new AppError('Unexpected request fields are not allowed', 400);
      }
    }

    const token = requireNonEmptyString(body.token, 'Reset token', 256);
    const password = validatePasswordPolicy(body.password);

    req.validatedBody = { token, password };
    next();
  } catch (error) {
    next(error);
  }
};
