import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import env from './config/env.js';
import { errorHandler, notFound } from './middleware/errorMiddleware.js';
import adminAnalyticsRoutes from './routes/adminAnalyticsRoutes.js';
import adminBookingRoutes from './routes/adminBookingRoutes.js';
import adminUserRoutes from './routes/adminUserRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import resourceRoutes from './routes/resourceRoutes.js';

const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Builds an Express application instance with configurable auth rate-limit isolation for tests.
 *
 * @param {object} [options]
 * @param {object} [options.authRateLimit]
 */
export const createApp = (options = {}) => {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.clientUrl,
      exposedHeaders: ['Content-Disposition'],
    }),
  );
  app.use(express.json({ limit: '16kb' }));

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

  app.use('/api/auth', createAuthRouter(options.authRateLimit));
  app.use('/api/admin/users', adminUserRoutes);
  app.use('/api/admin/analytics', adminAnalyticsRoutes);
  app.use('/api/admin/bookings', adminBookingRoutes);
  app.use('/api/resources', resourceRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

const app = createApp();

export default app;
