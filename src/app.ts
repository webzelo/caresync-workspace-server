import express, { type NextFunction, type Request, type Response } from "express";
import { env } from "./config/env.js";
import { requestLogger } from "./middlewares/request.middleware.js";
import { healthRouter } from "./modules/health/health.routes.js";
import type { ApiResponse } from "./utils/http-response.js";

export function createApp(): express.Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(requestLogger);

  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", env.CLIENT_URL);
    res.header("Access-Control-Allow-Credentials", "true");
    res.header("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    next();
  });

  app.use("/api/health", healthRouter);

  app.use((_req: Request, res: Response) => {
    const body: ApiResponse<null> = {
      success: false,
      message: "Route not found",
      data: null,
    };

    res.status(404).json(body);
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : "Unexpected server error";
    const body: ApiResponse<null> = {
      success: false,
      message: env.NODE_ENV === "production" ? "Internal server error" : message,
      data: null,
    };

    console.error(error);
    res.status(500).json(body);
  });

  return app;
}
