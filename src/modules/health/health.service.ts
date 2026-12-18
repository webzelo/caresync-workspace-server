import {
  getApplicationDatabaseHealth,
  type HealthResult,
} from "../../database/connection.js";
import { getBetterAuthDatabaseHealth } from "../../config/better-auth-db.js";

export interface DatabaseHealthReport {
  application: HealthResult;
  auth: Awaited<ReturnType<typeof getBetterAuthDatabaseHealth>>;
}

export interface HealthReport {
  status: "ok" | "degraded";
  uptimeSeconds: number;
  timestamp: string;
  database: DatabaseHealthReport;
}

const UNHEALTHY_STATUSES = new Set(["disconnected", "error"]);

export async function getDatabaseHealthReport(): Promise<DatabaseHealthReport> {
  const [application, auth] = await Promise.all([
    getApplicationDatabaseHealth(),
    getBetterAuthDatabaseHealth(),
  ]);

  return { application, auth };
}

export async function getHealthReport(): Promise<HealthReport> {
  const database = await getDatabaseHealthReport();
  const isHealthy = Object.values(database).every(
    (result) => !UNHEALTHY_STATUSES.has(result.status),
  );

  return {
    status: isHealthy ? "ok" : "degraded",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database,
  };
}
