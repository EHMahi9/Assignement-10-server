import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || 'assignment10';

let connected = false;

export async function connectDB() {
  if (connected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!uri) {
    throw new Error('MONGODB_URI is not defined in environment variables.');
  }

  await mongoose.connect(uri, { dbName });
  connected = true;
  console.log(`Connected to MongoDB Atlas database: ${dbName}`);
  return mongoose.connection;
}

export function getNativeDb() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Database not initialized. Call connectDB() first.');
  }
  return mongoose.connection.db;
}

export function getMongoClient() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Database not initialized. Call connectDB() first.');
  }
  return mongoose.connection.getClient();
}

export async function closeDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    connected = false;
  }
}
