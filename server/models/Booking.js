import mongoose from 'mongoose';

export const BOOKING_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'cancelled',
  'completed',
];

const isValidDate = (value) =>
  value instanceof Date && !Number.isNaN(value.getTime());

const bookingSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'User ID is required'],
      ref: 'User',
    },
    resourceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Resource ID is required'],
      ref: 'Resource',
    },
    startTime: {
      type: Date,
      required: [true, 'Start time is required'],
    },
    endTime: {
      type: Date,
      required: [true, 'End time is required'],
      validate: {
        validator(value) {
          if (!isValidDate(this.startTime) || !isValidDate(value)) {
            return true;
          }
          return value.getTime() > this.startTime.getTime();
        },
        message: 'End time must be strictly after start time',
      },
    },
    purpose: {
      type: String,
      required: [true, 'Booking purpose is required'],
      trim: true,
      maxlength: [500, 'Booking purpose cannot exceed 500 characters'],
    },
    // Only 'approved' bookings should block conflicting time slots in future booking logic.
    status: {
      type: String,
      enum: {
        values: BOOKING_STATUSES,
        message: 'Status must be one of: pending, approved, rejected, cancelled, completed',
      },
      default: 'pending',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Admin note cannot exceed 500 characters'],
    },
  },
  {
    timestamps: true,
  },
);

bookingSchema.index({ resourceId: 1, status: 1, startTime: 1, endTime: 1 });
bookingSchema.index({ userId: 1, startTime: -1 });
bookingSchema.index(
  { resourceId: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'approved' },
  },
);
bookingSchema.index(
  { userId: 1, resourceId: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'pending' },
  },
);

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;
