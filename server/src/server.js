import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './db/connect.js';

try {
  await connectDB(env.MONGODB_URI);
  console.log('Connected to MongoDB');
} catch (err) {
  console.error('Failed to connect to MongoDB:', err.message);
  process.exit(1);
}

const server = app.listen(env.PORT, (err) => {
  if (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
  console.log(`Heimdall listening on port ${env.PORT} (${env.NODE_ENV})`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  // Force exit if open connections keep the server from closing.
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await disconnectDB();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
