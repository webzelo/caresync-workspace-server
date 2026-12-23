import type { Server } from "node:http";
import {
  connectBetterAuthDatabase,
  disconnectBetterAuthDatabase,
  isBetterAuthDatabaseConfigured,
} from "./config/better-auth-db.js";
import { createApp } from "./app.js";
import { env, getTrustedOrigins, isGoogleOAuthConfigured } from "./config/env.js";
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
    console.log(`Auth base URL: ${env.BETTER_AUTH_BASE_URL}`);
    console.log(`Trusted origins: ${getTrustedOrigins().join(", ") || "(none)"}`);

    if (isGoogleOAuthConfigured()) {
      console.log(
        `Google OAuth redirect URI (add this in Google Cloud Console): ${env.BETTER_AUTH_BASE_URL.replace(/\/$/, "")}/api/auth/callback/google`,
      );
    } else {
      console.log("Google OAuth is not configured (GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET missing).");
    }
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

// const app = createApp()
// export default app; 

