import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';

beforeAll(async () => {
  await mongoose.connect(inject('mongoUri'), { dbName: 'heimdall-test' });
  // Build every registered model's indexes (e.g. the partial unique fingerprint
  // index) before any test relies on them.
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
});

beforeEach(async () => {
  // deleteMany, never dropDatabase(): dropping would also drop the indexes the
  // dedup and duplicate-key tests depend on.
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
});

afterAll(async () => {
  await mongoose.disconnect();
});
