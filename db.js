import { MongoClient, ServerApiVersion } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config();

const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || 'assignment10';

let client;
let dbInstance;

export async function connectDB() {
  if (dbInstance) return dbInstance;

  if (!uri) {
    throw new Error('MONGODB_URI is not defined in environment variables.');
  }

  client = new MongoClient(uri, {
    serverApi: {
      version: ServerApiVersion.v1,
      strict: true,
      deprecationErrors: true,
    },
  });

  await client.connect();
  dbInstance = client.db(dbName);
  console.log(`Connected to MongoDB Atlas database: ${dbName}`);
  return dbInstance;
}

export function getDB() {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call connectDB() first.');
  }
  return dbInstance;
}

export async function closeDB() {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}
