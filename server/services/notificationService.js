import Notification from '../models/Notification.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { formatIstTimeString, getIstDateString } from '../utils/slotTime.js';

const ROLE_LABELS = {
  faculty: 'Faculty',
  club_head: 'Club Head',
  admin: 'Administrator',
};

const truncateText = (value = '', maxLength = 160) => {
  const clean = String(value).trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return `${clean.slice(0, maxLength - 3)}...`;
};

const formatNotification = (doc) => ({
  id: doc._id.toString(),
  recipientId: doc.recipientId.toString(),
  type: doc.type,
  title: doc.title,
  message: doc.message,
  ...(doc.relatedEntity?.entityId
    ? {
        relatedEntity: {
          entityType: doc.relatedEntity.entityType,
          entityId: doc.relatedEntity.entityId.toString(),
        },
      }
    : {}),
  isRead: Boolean(doc.isRead),
  ...(doc.readAt ? { readAt: doc.readAt } : {}),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const getApprovedAdminIds = async () => {
  const admins = await User.find({ role: 'admin', approvalStatus: 'approved' })
    .select('_id')
    .lean();
  return admins.map((admin) => admin._id);
};

/**
 * Persists notifications safely without aborting or corrupting upstream domain operations.
 */
const dispatchNotificationDocuments = async (documents) => {
  if (!Array.isArray(documents) || documents.length === 0) {
    return;
  }

  try {
    await Notification.insertMany(documents, { ordered: false });
  } catch (error) {
    const code = error?.code ?? error?.cause?.code;
    if (code === 11000) {
      return;
    }

    if (Array.isArray(error?.writeErrors) && error.writeErrors.every((e) => e.code === 11000)) {
      return;
    }

    console.error('Notification creation failed:', error?.message || 'Unknown error');
  }
};

export const notifyAdminsOfNewRegistration = async (user) => {
  try {
    const adminIds = await getApprovedAdminIds();
    if (adminIds.length === 0) {
      return;
    }

    const userId = user?._id || user?.id;
    const roleLabel = ROLE_LABELS[user.role] || user.role;
    const message = truncateText(
      `${user.name} (${roleLabel}) registered and is awaiting administrator approval.`,
      500,
    );

    const docs = adminIds.map((recipientId) => ({
      recipientId,
      type: 'account_registration',
      title: 'New Account Registration',
      message,
      relatedEntity: { entityType: 'user', entityId: userId },
      eventKey: `account_registration:${userId.toString()}`,
    }));

    await dispatchNotificationDocuments(docs);
  } catch (error) {
    console.error('Registration notification dispatch failed:', error?.message || 'Unknown error');
  }
};

export const notifyUserOfAccountDecision = async ({ user, targetStatus, rejectionReason }) => {
  try {
    const userId = user?._id || user?.id;
    const isApproved = targetStatus === 'approved';
    const type = isApproved ? 'account_approved' : 'account_rejected';
    const title = isApproved ? 'Account Approved' : 'Account Registration Rejected';
    const reasonSuffix =
      !isApproved && rejectionReason
        ? ` Reason: ${truncateText(rejectionReason, 240)}`
        : '';
    const message = isApproved
      ? 'Your ReserveHub account has been approved. You can now sign in and book resources.'
      : truncateText(
          `Your ReserveHub account registration was rejected.${reasonSuffix}`,
          500,
        );

    await dispatchNotificationDocuments([
      {
        recipientId: userId,
        type,
        title,
        message,
        relatedEntity: { entityType: 'user', entityId: userId },
        eventKey: `${type}:${userId.toString()}`,
      },
    ]);
  } catch (error) {
    console.error('Account decision notification dispatch failed:', error?.message || 'Unknown error');
  }
};

const formatBookingWindow = (booking) => {
  const start = new Date(booking.startTime);
  const end = new Date(booking.endTime);
  return `${getIstDateString(start)} (${formatIstTimeString(start)}–${formatIstTimeString(end)} IST)`;
};

export const notifyAdminsOfNewBooking = async (booking) => {
  try {
    const adminIds = await getApprovedAdminIds();
    if (adminIds.length === 0) {
      return;
    }

    const bookingId = booking?._id || booking?.id;
    const requesterName = booking?.user?.name || 'A user';
    const resourceName = booking?.resource?.name || 'a resource';
    const message = truncateText(
      `${requesterName} requested ${resourceName} on ${formatBookingWindow(booking)}.`,
      500,
    );

    const docs = adminIds.map((recipientId) => ({
      recipientId,
      type: 'booking_requested',
      title: 'New Booking Request',
      message,
      relatedEntity: { entityType: 'booking', entityId: bookingId },
      eventKey: `booking_requested:${bookingId.toString()}`,
    }));

    await dispatchNotificationDocuments(docs);
  } catch (error) {
    console.error('Booking request notification dispatch failed:', error?.message || 'Unknown error');
  }
};

export const notifyUserOfBookingDecision = async ({ booking, status }) => {
  try {
    const bookingId = booking?._id || booking?.id;
    const recipientId = booking?.userId;
    if (!recipientId) {
      return;
    }

    const isApproved = status === 'approved';
    const type = isApproved ? 'booking_approved' : 'booking_rejected';
    const title = isApproved ? 'Booking Approved' : 'Booking Rejected';
    const resourceName = booking?.resource?.name || 'campus resource';
    const noteSuffix = booking?.adminNote
      ? ` Note: ${truncateText(booking.adminNote, 200)}`
      : '';
    const message = truncateText(
      `Your booking for ${resourceName} on ${formatBookingWindow(booking)} has been ${status}.${noteSuffix}`,
      500,
    );

    await dispatchNotificationDocuments([
      {
        recipientId,
        type,
        title,
        message,
        relatedEntity: { entityType: 'booking', entityId: bookingId },
        eventKey: `${type}:${bookingId.toString()}`,
      },
    ]);
  } catch (error) {
    console.error('Booking decision notification dispatch failed:', error?.message || 'Unknown error');
  }
};

export const notifyAdminsOfBookingCancellation = async (booking) => {
  try {
    const adminIds = await getApprovedAdminIds();
    if (adminIds.length === 0) {
      return;
    }

    const bookingId = booking?._id || booking?.id;
    const requesterName = booking?.user?.name || 'A user';
    const resourceName = booking?.resource?.name || 'a resource';
    const message = truncateText(
      `${requesterName} cancelled their booking for ${resourceName} on ${formatBookingWindow(booking)}.`,
      500,
    );

    const docs = adminIds.map((recipientId) => ({
      recipientId,
      type: 'booking_cancelled',
      title: 'Booking Cancelled',
      message,
      relatedEntity: { entityType: 'booking', entityId: bookingId },
      eventKey: `booking_cancelled:${bookingId.toString()}`,
    }));

    await dispatchNotificationDocuments(docs);
  } catch (error) {
    console.error('Booking cancellation notification dispatch failed:', error?.message || 'Unknown error');
  }
};

export const listUserNotifications = async ({
  recipientId,
  page = 1,
  limit = 10,
  unreadOnly = false,
}) => {
  const query = {
    recipientId,
    ...(unreadOnly ? { isRead: false } : {}),
  };

  const skip = (page - 1) * limit;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments(query),
    Notification.countDocuments({ recipientId, isRead: false }),
  ]);

  const totalPages = total === 0 ? 1 : Math.ceil(total / limit);

  return {
    notifications: items.map(formatNotification),
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasMore: page < totalPages,
    },
  };
};

export const getUnreadNotificationCount = async (recipientId) => {
  const unreadCount = await Notification.countDocuments({ recipientId, isRead: false });
  return { unreadCount };
};

export const markNotificationAsRead = async ({ notificationId, recipientId }) => {
  const existing = await Notification.findById(notificationId).lean();
  if (!existing) {
    throw new AppError('Notification not found', 404);
  }

  if (existing.recipientId.toString() !== recipientId.toString()) {
    throw new AppError('You do not have permission to modify this notification', 403);
  }

  let updatedDoc = existing;
  if (!existing.isRead) {
    updatedDoc = await Notification.findOneAndUpdate(
      { _id: notificationId, recipientId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();

    if (!updatedDoc) {
      updatedDoc = await Notification.findOne({ _id: notificationId, recipientId }).lean();
    }

    if (!updatedDoc) {
      throw new AppError('Notification not found', 404);
    }
  }

  const unreadCount = await Notification.countDocuments({ recipientId, isRead: false });

  return {
    notification: formatNotification(updatedDoc),
    unreadCount,
  };
};

export const markAllNotificationsAsRead = async (recipientId) => {
  const result = await Notification.updateMany(
    { recipientId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );

  const unreadCount = await Notification.countDocuments({ recipientId, isRead: false });

  return {
    modifiedCount: result.modifiedCount,
    unreadCount,
  };
};
