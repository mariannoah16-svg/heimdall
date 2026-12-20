import { MongoMemoryServer } from 'mongodb-memory-server';

/** Starts one in-memory MongoDB for the whole run and shares its URI with test files. */
export default async function setup(project) {
  const mongod = await MongoMemoryServer.create();
  project.provide('mongoUri', mongod.getUri());

  return async () => {
    await mongod.stop();
  };
}
