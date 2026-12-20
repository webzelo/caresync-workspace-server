import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { MongoClient, type Db } from "mongodb";
import { BETTER_AUTH_COLLECTIONS } from "./collections.js";
import { env } from "./env.js";

export type BetterAuthAdapterFactory = ReturnType<typeof mongodbAdapter>;

export interface BetterAuthConnectionOptions {
  uri?: string;
  dbName?: string;
}

let clientPromise: Promise<MongoClient> | null = null;
let connectedClient: MongoClient | null = null;

function resolveUri(uri?: string): string {
  const resolved = uri ?? env.BETTER_AUTH_MONGODB_URI ?? env.MONGODB_URI;

  if (!resolved) {
    throw new Error("BETTER_AUTH_MONGODB_URI or MONGODB_URI is not configured");
  }

  return resolved;
}

export function isBetterAuthDatabaseConfigured(): boolean {
  return Boolean(env.BETTER_AUTH_MONGODB_URI ?? env.MONGODB_URI);
}

export async function connectBetterAuthDatabase(
  options: BetterAuthConnectionOptions = {},
): Promise<MongoClient> {
  const uri = resolveUri(options.uri);

  if (!clientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
      serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    });

    clientPromise = client
      .connect()
      .then(async (connectedClientInstance) => {
        await connectedClientInstance
          .db(options.dbName ?? env.BETTER_AUTH_DB_NAME)
          .command({ ping: 1 });
        connectedClient = connectedClientInstance;
        return connectedClientInstance;
      })
      .catch((error: unknown) => {
        clientPromise = null;
        connectedClient = null;
        throw error;
      });
  }

  return clientPromise;
}

export function getBetterAuthMongoClient(): MongoClient | null {
  return connectedClient;
}

export function getBetterAuthDb(): Db {
  if (!connectedClient) {
    throw new Error(
      "Better Auth MongoDB client is not connected. Call connectBetterAuthDatabase() first.",
    );
  }

  return connectedClient.db(env.BETTER_AUTH_DB_NAME);
}

export function createBetterAuthAdapterFactory(): BetterAuthAdapterFactory {
  if (!connectedClient) {
    throw new Error(
      "Better Auth MongoDB client is not connected. Call connectBetterAuthDatabase() first.",
    );
  }

  return mongodbAdapter(getBetterAuthDb(), {
    client: connectedClient,
    usePlural: false,
    transaction: env.BETTER_AUTH_USE_TRANSACTIONS,
  });
}

export async function disconnectBetterAuthDatabase(): Promise<void> {
  if (connectedClient) {
    await connectedClient.close();
  }

  clientPromise = null;
  connectedClient = null;
}

export async function getBetterAuthDatabaseHealth(): Promise<{
  status: "connected" | "disconnected" | "notConfigured" | "error";
  message: string;
  collections: readonly string[];
}> {
  const collections = Object.values(BETTER_AUTH_COLLECTIONS);

  if (!isBetterAuthDatabaseConfigured() && !connectedClient) {
    return {
      status: "notConfigured",
      message: "Better Auth MongoDB URI is not configured",
      collections,
    };
  }

  if (!connectedClient) {
    return {
      status: "disconnected",
      message: "Better Auth MongoDB client is not connected",
      collections,
    };
  }

  try {
    await connectedClient.db(env.BETTER_AUTH_DB_NAME).command({ ping: 1 });
    return {
      status: "connected",
      message: "Better Auth MongoDB client is connected",
      collections,
    };
  } catch {
    return {
      status: "error",
      message: "Better Auth MongoDB ping failed",
      collections,
    };
  }
}
