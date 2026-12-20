import mongoose from 'mongoose';

export async function connectDB(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
