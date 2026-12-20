import type { Server } from "node:http";
import {
  connectBetterAuthDatabase,
  disconnectBetterAuthDatabase,
  isBetterAuthDatabaseConfigured,
} from "./config/better-auth-db.js";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import {
  connectApplicationDatabase,
  disconnectApplicationDatabase,
  isApplicationDatabaseConfigured,
} from "./database/connection.js";
import { getAuth } from "./config/auth.js";

let server: Server | undefined;

async function start(): Promise<void> {
  if (isApplicationDatabaseConfigured()) {
    await connectApplicationDatabase();
  }

  if (isBetterAuthDatabaseConfigured()) {
    await connectBetterAuthDatabase();
    // Initialize Better Auth (and JWKS keys) once on startup.
    await getAuth();
  }

  const app = await createApp();
  server = app.listen(env.PORT, () => {
    console.log(`CareSync server listening on http://localhost:${env.PORT}`);
  });
}

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}. Closing CareSync server.`);

  server?.close();

  await Promise.allSettled([
    disconnectApplicationDatabase(),
    disconnectBetterAuthDatabase(),
  ]);

  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

void start().catch((error: unknown) => {
  console.error("Failed to start CareSync server:", error);
  process.exit(1);
});
