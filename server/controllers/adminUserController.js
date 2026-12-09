import {
  approveUserAccount,
  getManagedUserById,
  listManagedUsers,
  rejectUserAccount,
} from '../services/adminUserService.js';

export const getUsers = async (req, res, next) => {
  try {
    const users = await listManagedUsers(req.validatedQuery);

    res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    next(error);
  }
};

export const getUserById = async (req, res, next) => {
  try {
    const user = await getManagedUserById(req.params.id);

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const approveUser = async (req, res, next) => {
  try {
    const user = await approveUserAccount(req.params.id, req.user._id);

    res.status(200).json({
      success: true,
      message: 'User account approved successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectUser = async (req, res, next) => {
  try {
    const user = await rejectUserAccount(
      req.params.id,
      req.user._id,
      req.validatedBody.rejectionReason,
    );

    res.status(200).json({
      success: true,
      message: 'User account rejected successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};
