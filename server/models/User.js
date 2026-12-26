import mongoose from 'mongoose';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_ROLES = ['club_head', 'faculty', 'admin'];
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

const requiresInstitutionalInfo = function () {
  return this.role === 'faculty' || this.role === 'club_head';
};

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      // Password hashing must be implemented before registration stores user passwords.
      select: false,
    },
    role: {
      type: String,
      required: [true, 'Role is required'],
      enum: {
        values: USER_ROLES,
        message: 'Role must be one of: club_head, faculty, admin',
      },
    },
    approvalStatus: {
      type: String,
      enum: {
        values: APPROVAL_STATUSES,
        message: 'Approval status must be one of: pending, approved, rejected',
      },
      default: 'pending',
    },
    institutionalId: {
      type: String,
      trim: true,
      maxlength: [50, 'Institutional ID cannot exceed 50 characters'],
      required: [
        requiresInstitutionalInfo,
        'Institutional ID is required for faculty and club heads',
      ],
    },
    department: {
      type: String,
      trim: true,
      maxlength: [100, 'Department cannot exceed 100 characters'],
      required: [
        requiresInstitutionalInfo,
        'Department is required for faculty and club heads',
      ],
    },
    clubName: {
      type: String,
      trim: true,
      maxlength: [100, 'Club name cannot exceed 100 characters'],
      required: [
        function () {
          return this.role === 'club_head';
        },
        'Club name is required for club heads',
      ],
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [500, 'Rejection reason cannot exceed 500 characters'],
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    resetPasswordTokenHash: {
      type: String,
      select: false,
    },
    resetPasswordExpiresAt: {
      type: Date,
      select: false,
    },
  },
  {
    timestamps: true,
  },
);

userSchema.index({ approvalStatus: 1, role: 1 });

const User = mongoose.model('User', userSchema);

export default User;
