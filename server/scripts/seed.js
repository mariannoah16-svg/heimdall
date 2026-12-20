// npm run seed -- --yes: replaces all services, deploys and incidents in MONGODB_URI
// with sample data.
//
// --yes is checked before the environment is loaded, so even a mistyped command with
// no .env at all explains itself instead of failing on config.
if (!process.argv.slice(2).includes('--yes')) {
  console.error(
    [
      'Refusing to seed without --yes.',
      'Seeding DELETES every service, deploy and incident in the database at MONGODB_URI',
      'and replaces them with sample data. To go ahead, run:',
      '',
      '  npm run seed -- --yes',
    ].join('\n'),
  );
  process.exit(1);
}

const { env } = await import('../src/config/env.js');

if (env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV is "production". Seeding deletes all services, deploys and incidents.');
  process.exit(1);
}

const { default: mongoose } = await import('mongoose');
const { connectDB, disconnectDB } = await import('../src/db/connect.js');
const { seedDatabase } = await import('./seedData.js');

try {
  await connectDB(env.MONGODB_URI);
  // Host and database name only: never echo the URI, which may hold credentials.
  const { host, port, name } = mongoose.connection;
  console.log(`Seeding database "${name}" on ${host}${port ? `:${port}` : ''}`);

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
