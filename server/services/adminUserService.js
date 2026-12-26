import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { notifyUserOfAccountDecision } from './notificationService.js';

const MANAGED_ROLES = ['faculty', 'club_head'];

export const formatManagedUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  approvalStatus: user.approvalStatus,
  ...(user.institutionalId ? { institutionalId: user.institutionalId } : {}),
  ...(user.department ? { department: user.department } : {}),
  ...(user.clubName ? { clubName: user.clubName } : {}),
  ...(user.reviewedBy ? { reviewedBy: user.reviewedBy.toString() } : {}),
  ...(user.reviewedAt ? { reviewedAt: user.reviewedAt } : {}),
  ...(user.rejectionReason ? { rejectionReason: user.rejectionReason } : {}),
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

export const listManagedUsers = async (filters = {}) => {
  const query = {
    role: filters.role ? filters.role : { $in: MANAGED_ROLES },
    ...(filters.approvalStatus ? { approvalStatus: filters.approvalStatus } : {}),
  };

  const users = await User.find(query).sort({ createdAt: -1 }).lean();
  return users.map(formatManagedUser);
};

export const getManagedUserById = async (userId) => {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw new AppError('User not found', 404);
  }

  if (!MANAGED_ROLES.includes(user.role)) {
    throw new AppError(
      'Administrator accounts cannot be managed through user approval endpoints',
      403,
    );
  }

  return formatManagedUser(user);
};

const transitionApprovalStatus = async ({
  userId,
  adminId,
  targetStatus,
  rejectionReason,
}) => {
  const update = {
    $set: {
      approvalStatus: targetStatus,
      reviewedBy: adminId,
      reviewedAt: new Date(),
      ...(targetStatus === 'rejected' && rejectionReason ? { rejectionReason } : {}),
    },
    ...(targetStatus === 'approved' ? { $unset: { rejectionReason: 1 } } : {}),
  };

  const updatedUser = await User.findOneAndUpdate(
    {
      _id: userId,
      role: { $in: MANAGED_ROLES },
      approvalStatus: 'pending',
    },
    update,
    {
      returnDocument: 'after',
      runValidators: true,
    },
  ).lean();

  if (updatedUser) {
    await notifyUserOfAccountDecision({
      user: updatedUser,
      targetStatus,
      rejectionReason,
    });
    return formatManagedUser(updatedUser);
  }

  const existing = await User.findById(userId).select('role approvalStatus').lean();
  if (!existing) {
    throw new AppError('User not found', 404);
  }

  if (!MANAGED_ROLES.includes(existing.role)) {
    throw new AppError(
      'Administrator accounts cannot be managed through user approval endpoints',
      403,
    );
  }

  if (existing.approvalStatus === 'approved') {
    throw new AppError(
      targetStatus === 'approved'
        ? 'User account is already approved'
        : 'Approved user accounts cannot be rejected',
      409,
    );
  }

  if (existing.approvalStatus === 'rejected') {
    throw new AppError(
      targetStatus === 'rejected'
        ? 'User account is already rejected'
        : 'Rejected user accounts cannot be approved',
      409,
    );
  }

  throw new AppError('Unable to update user approval status', 409);
};

export const approveUserAccount = (userId, adminId) =>
  transitionApprovalStatus({
    userId,
    adminId,
    targetStatus: 'approved',
  });

export const rejectUserAccount = (userId, adminId, rejectionReason) =>
  transitionApprovalStatus({
    userId,
    adminId,
    targetStatus: 'rejected',
    rejectionReason,
  });
