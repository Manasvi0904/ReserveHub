import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze([
  'account_registration',
  'account_approved',
  'account_rejected',
  'booking_requested',
  'booking_approved',
  'booking_rejected',
  'booking_cancelled',
]);

export const NOTIFICATION_ENTITY_TYPES = Object.freeze(['user', 'booking']);

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient is required'],
    },
    type: {
      type: String,
      required: [true, 'Notification type is required'],
      enum: {
        values: NOTIFICATION_TYPES,
        message: `Notification type must be one of: ${NOTIFICATION_TYPES.join(', ')}`,
      },
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [160, 'Notification title cannot exceed 160 characters'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [500, 'Notification message cannot exceed 500 characters'],
    },
    relatedEntity: {
      type: {
        entityType: {
          type: String,
          required: true,
          enum: NOTIFICATION_ENTITY_TYPES,
        },
        entityId: {
          type: mongoose.Schema.Types.ObjectId,
          required: true,
        },
      },
      default: undefined,
      _id: false,
    },
    eventKey: {
      type: String,
      trim: true,
      maxlength: [120, 'Event key cannot exceed 120 characters'],
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index(
  { recipientId: 1, eventKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      eventKey: { $type: 'string' },
    },
  },
);

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
