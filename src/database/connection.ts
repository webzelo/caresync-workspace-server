import mongoose from "mongoose";
import { env } from "../config/env.js";
import { createModelIndexes } from "../models/index.js";

let connectionPromise: Promise<typeof mongoose> | null = null;

export interface HealthResult {
  status: "connected" | "disconnected" | "notConfigured" | "error";
  message: string;
  dbName: string;
}

export function isApplicationDatabaseConfigured(): boolean {
  return Boolean(env.MONGODB_URI);
}

export async function connectApplicationDatabase(
  uri = env.MONGODB_URI,
): Promise<typeof mongoose> {
  if (!uri) {
    throw new Error("MONGODB_URI is not configured");
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(uri, {
        dbName: env.MONGODB_DB_NAME,
        maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
        serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
        autoIndex: false,
      })
      .then(async (connection) => {
        await createModelIndexes();
        return connection;
      });
  }

  try {
    return await connectionPromise;
  } catch (error) {
    connectionPromise = null;
    throw error;
  }
}

export async function disconnectApplicationDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connectionPromise = null;
}

export async function getApplicationDatabaseHealth(): Promise<HealthResult> {
  if (!isApplicationDatabaseConfigured() && mongoose.connection.readyState === 0) {
    return {
      status: "notConfigured",
      message: "MONGODB_URI is not configured",
      dbName: env.MONGODB_DB_NAME,
    };
  }

  if (mongoose.connection.readyState !== 1) {
    return {
      status: "disconnected",
      message: "Mongoose is not connected",
      dbName: env.MONGODB_DB_NAME,
    };
  }

  try {
    if (!mongoose.connection.db) {
      throw new Error("Mongoose connection has no database handle");
    }

    await mongoose.connection.db.admin().command({ ping: 1 });

    return {
      status: "connected",
      message: "Mongoose connection is healthy",
      dbName: env.MONGODB_DB_NAME,
    };
  } catch {
    return {
      status: "error",
      message: "MongoDB ping failed",
      dbName: env.MONGODB_DB_NAME,
    };
  }
}
