import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import '../config/env.js';
import User from '../models/User.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SALT_ROUNDS = 10;

const sanitizeErrorMessage = (error) => {
  const raw = error?.message || 'Unexpected admin provisioning error';
  return typeof raw === 'string'
    ? raw.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@')
    : 'Unexpected admin provisioning error';
};

const validateAdminEnv = () => {
  const rawName = process.env.ADMIN_NAME;
  const rawEmail = process.env.ADMIN_EMAIL;
  const rawPassword = process.env.ADMIN_PASSWORD;

  if (typeof rawName !== 'string' || rawName.trim().length < 2 || rawName.trim().length > 100) {
    throw new Error('ADMIN_NAME is required and must be between 2 and 100 characters.');
  }

  if (typeof rawEmail !== 'string' || rawEmail.trim().length === 0) {
    throw new Error('ADMIN_EMAIL is required.');
  }

  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new Error('ADMIN_EMAIL must be a valid email address.');
  }

  if (typeof rawPassword !== 'string' || rawPassword.length < 8) {
    throw new Error('ADMIN_PASSWORD is required and must be at least 8 characters long.');
  }

  if (Buffer.byteLength(rawPassword, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD cannot exceed 72 UTF-8 bytes.');
  }

  return {
    name: rawName.trim(),
    email,
    password: rawPassword,
  };
};

const seedAdmin = async () => {
  let credentials;
  try {
    credentials = validateAdminEnv();
  } catch (error) {
    console.error(`Admin provisioning configuration error: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  try {
    await connectDB();

    const existingUser = await User.findOne({ email: credentials.email })
      .select('role approvalStatus')
      .lean();

    if (existingUser) {
      if (existingUser.role === 'admin' && existingUser.approvalStatus === 'approved') {
        console.log(`Approved admin account already exists for ${credentials.email}; skipping.`);
        return;
      }

      if (existingUser.role === 'admin') {
        console.error(
          `Refusing to reactivate or overwrite existing non-approved admin account for ${credentials.email}.`,
        );
      } else {
        console.error(
          `Refusing to promote or overwrite existing non-admin account for ${credentials.email}.`,
        );
      }
      process.exitCode = 1;
      return;
    }

    const passwordHash = await bcrypt.hash(credentials.password, SALT_ROUNDS);

    await User.create({
      name: credentials.name,
      email: credentials.email,
      password: passwordHash,
      role: 'admin',
      approvalStatus: 'approved',
    });

    console.log(`Initial admin account provisioned for ${credentials.email}.`);
  } catch (error) {
    console.error(`Admin provisioning failed: ${sanitizeErrorMessage(error)}`);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log('MongoDB connection closed.');
    }
  }
};

seedAdmin();
