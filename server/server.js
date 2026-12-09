import env from './config/env.js';
import app from './app.js';
import connectDB from './config/db.js';

const startServer = async () => {
  try {
    await connectDB();

    app.listen(env.port, () => {
      console.log(`ReserveHub server running in ${env.nodeEnv} mode on http://localhost:${env.port}`);
    });
  } catch (error) {
    console.error(`Server startup failed: ${error?.message || 'Unable to connect to database'}`);
    process.exit(1);
  }
};

startServer();
