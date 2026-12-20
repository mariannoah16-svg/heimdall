// npm run seed: replaces all services, deploys and incidents in MONGODB_URI with sample data.
import { env } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/db/connect.js';
import { seedDatabase } from './seedData.js';

if (env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV is "production". Seeding deletes all services, deploys and incidents.');
  process.exit(1);
}

try {
  await connectDB(env.MONGODB_URI);
  const summary = await seedDatabase();
  console.log(
    `Seeded ${summary.services} services, ${summary.deploys} deploys and ${summary.incidents} incidents.`,
  );
  console.log(`Open the checkout incident at /incidents/${summary.checkoutIncidentId}`);
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
