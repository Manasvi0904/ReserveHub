import { loginUser, registerUser, sanitizeUser } from '../services/authService.js';

export const register = async (req, res, next) => {
  try {
    const user = await registerUser(req.validatedBody);

    res.status(201).json({
      success: true,
      message: 'Registration submitted. Your account is pending administrator approval.',
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { token, user } = await loginUser(req.validatedBody);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = (req, res) => {
  res.status(200).json({
    success: true,
    user: sanitizeUser(req.user),
  });
};
