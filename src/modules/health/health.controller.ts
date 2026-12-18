import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";

export function healthCheck(_req: Request, res: Response): void {
  sendSuccess(
    res,
    {
      status: "ok",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    "CareSync server is healthy",
  );
}
