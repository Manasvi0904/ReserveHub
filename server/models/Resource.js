import mongoose from 'mongoose';

export const RESOURCE_CATEGORIES = [
  'meeting-room',
  'conference-room',
  'study-room',
  'laboratory',
  'seminar-hall',
  'auditorium',
  'classroom',
  'equipment',
  'other',
];

const resourceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Resource name is required'],
      trim: true,
      minlength: [2, 'Resource name must be at least 2 characters long'],
      maxlength: [100, 'Resource name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: RESOURCE_CATEGORIES,
        message: `Category must be one of: ${RESOURCE_CATEGORIES.join(', ')}`,
      },
    },
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      validate: {
        validator: Number.isInteger,
        message: 'Capacity must be an integer',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

resourceSchema.index({ category: 1, isActive: 1 });

const Resource = mongoose.model('Resource', resourceSchema);

export default Resource;
