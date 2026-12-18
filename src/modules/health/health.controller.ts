import type { Request, Response } from "express";
import type { ApiResponse } from "../../utils/http-response.js";
import {
  getDatabaseHealthReport,
  getHealthReport,
  type DatabaseHealthReport,
  type HealthReport,
} from "./health.service.js";

export async function healthCheck(_req: Request, res: Response): Promise<void> {
  const report: HealthReport = await getHealthReport();
  const isHealthy = report.status === "ok";
  const body: ApiResponse<HealthReport> = {
    success: isHealthy,
    message: isHealthy ? "CareSync server is healthy" : "CareSync server is degraded",
    data: report,
  };

  res.status(isHealthy ? 200 : 503).json(body);
}

export async function databaseHealthCheck(_req: Request, res: Response): Promise<void> {
  const report: DatabaseHealthReport = await getDatabaseHealthReport();
  const isHealthy = Object.values(report).every(
    (result) => result.status === "connected" || result.status === "notConfigured",
  );
  const body: ApiResponse<DatabaseHealthReport> = {
    success: isHealthy,
    message: isHealthy ? "Database checks passed" : "Database checks failed",
    data: report,
  };

  res.status(isHealthy ? 200 : 503).json(body);
}
