import mongoose from 'mongoose';

const BOOKING_STATUSES = ['confirmed', 'cancelled', 'completed'];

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
    status: {
      type: String,
      enum: {
        values: BOOKING_STATUSES,
        message: 'Status must be one of: confirmed, cancelled, completed',
      },
      default: 'confirmed',
    },
  },
  {
    timestamps: true,
  },
);

bookingSchema.index({ resourceId: 1, status: 1, startTime: 1, endTime: 1 });
bookingSchema.index({ userId: 1, startTime: -1 });

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;
