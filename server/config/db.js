import mongoose from 'mongoose';
import env from './env.js';

const sanitizeConnectionError = (error) => {
  const safeMessage =
    typeof error?.message === 'string' && error.message.length > 0
      ? error.message.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@')
      : 'Database connection failed';
  return new Error(safeMessage, { cause: error });
};

/**
 * Establishes a connection to MongoDB using the validated environment config.
 * Propagates sanitized connection errors to the caller so cleanup/exit is handled there.
 */
const connectDB = async () => {
  try {
    const conn = await mongoose.connect(env.mongoUri);
    console.log(`MongoDB connected (database: ${conn.connection.name})`);
    return conn;
  } catch (error) {
    const sanitizedError = sanitizeConnectionError(error);
    console.error(`MongoDB connection error: ${sanitizedError.message}`);
    throw sanitizedError;
  }
};

export default connectDB;
