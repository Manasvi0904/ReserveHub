import env from './config/env.js';
import app from './app.js';
import connectDB from './config/db.js';
import Booking from './models/Booking.js';
import Resource from './models/Resource.js';
import User from './models/User.js';

const startServer = async () => {
  try {
    await connectDB();
    await Promise.all([User.init(), Resource.init(), Booking.init()]);

    app.listen(env.port, () => {
      console.log(`ReserveHub server running in ${env.nodeEnv} mode on http://localhost:${env.port}`);
    });
  } catch (error) {
    console.error(`Server startup failed: ${error?.message || 'Unable to initialize server'}`);
    process.exit(1);
  }
};

startServer();
