import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import env from './config/env.js';
import { errorHandler, notFound } from './middleware/errorMiddleware.js';
import adminUserRoutes from './routes/adminUserRoutes.js';
import authRoutes from './routes/authRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import resourceRoutes from './routes/resourceRoutes.js';

const app = express();

const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

app.use(
  cors({
    origin: env.clientUrl,
  }),
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;
  const database = DB_STATES[mongoose.connection.readyState] || 'unknown';

  res.status(isDbConnected ? 200 : 503).json({
    success: isDbConnected,
    status: isDbConnected ? 'ok' : 'degraded',
    message: isDbConnected
      ? 'ReserveHub API is running'
      : 'ReserveHub API is unavailable: database not connected',
    database,
    uptime: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin/users', adminUserRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/bookings', bookingRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
