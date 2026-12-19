import express, { type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "./config/auth.js";
import { env, getTrustedOrigins } from "./config/env.js";
import { requireAuth, requireRole } from "./middlewares/auth.middleware.js";
import { requestLogger } from "./middlewares/request.middleware.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import type { ApiResponse } from "./utils/http-response.js";
import { publicRouter } from "./modules/public/public.routes.js";

export async function createApp(): Promise<express.Express> {
  const app = express();
  const auth = await getAuth();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const allowedOrigins = new Set(getTrustedOrigins());
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.header("Access-Control-Allow-Origin", origin);
      res.header("Vary", "Origin");
    } else {
      res.header("Vary", "Origin");
    }

    res.header("Access-Control-Allow-Credentials", "true");
    res.header("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With",
    );

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    next();
  });

  // Better Auth must be mounted before express.json() for its own routes.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(requestLogger);

  app.use("/api/health", healthRouter);

  app.use("/api/v1", authRouter);
  app.use("/api/v1", publicRouter);

  // Explicit 401/403 probes for smoke tests and clients.
  app.get("/api/v1/protected/ping", requireAuth, (_req, res) => {
    const body: ApiResponse<{ ok: true }> = {
      success: true,
      message: "Authenticated",
      data: { ok: true },
    };
    res.status(200).json(body);
  });

  app.get("/api/v1/admin/probe", requireAuth, requireRole("ADMIN"), (_req, res) => {
    const body: ApiResponse<{ ok: true }> = {
      success: true,
      message: "Admin access granted",
      data: { ok: true },
    };
    res.status(200).json(body);
  });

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
