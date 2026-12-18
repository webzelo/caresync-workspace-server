import {
  connectBetterAuthDatabase,
  disconnectBetterAuthDatabase,
  getBetterAuthDatabaseHealth,
  isBetterAuthDatabaseConfigured,
} from "../config/better-auth-db.js";
import {
  connectApplicationDatabase,
  disconnectApplicationDatabase,
  getApplicationDatabaseHealth,
} from "../database/connection.js";

async function main(): Promise<void> {
  await connectApplicationDatabase();

  if (isBetterAuthDatabaseConfigured()) {
    await connectBetterAuthDatabase();
  }

  const report = {
    application: await getApplicationDatabaseHealth(),
    auth: await getBetterAuthDatabaseHealth(),
  };

  console.log(JSON.stringify(report, null, 2));

  const failed = Object.values(report).some(
    (result) => result.status === "error" || result.status === "disconnected",
  );

  if (failed) {
    throw new Error("Database health check failed");
  }
}

void main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Database check failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.allSettled([
      disconnectApplicationDatabase(),
      disconnectBetterAuthDatabase(),
    ]);
  });
