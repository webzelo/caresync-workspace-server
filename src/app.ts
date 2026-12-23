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
import { doctorRouter } from "./modules/doctors/doctor.routes.js";
import { adminDoctorsRouter } from "./modules/admin/admin-doctors.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { adminDepartmentsRouter } from "./modules/departments/department.routes.js";
import { adminClinicsRouter } from "./modules/clinics/clinic.routes.js";
import { operatorMetaRouter } from "./modules/doctors/operator-meta.routes.js";
import { uploadRouter } from "./modules/uploads/upload.routes.js";
import { slotRouter } from "./modules/slots/slot.routes.js";
import { appointmentRouter } from "./modules/appointments/appointment.routes.js";
import { paymentRouter } from "./modules/payments/payment.routes.js";
import { operatorRouter } from "./modules/operator/operator.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { wishlistRouter } from "./modules/wishlist/wishlist.routes.js";
import { invoiceRouter } from "./modules/invoices/invoice.routes.js";
import { supportRouter } from "./modules/support/support.routes.js";
import { AppError } from "./utils/app-error.js";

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

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: false, limit: "2mb" }));
  app.use(requestLogger);

  app.use("/api/health", healthRouter);

  app.use("/api/v1", authRouter);
  app.use("/api/v1", publicRouter);
  app.use("/api/v1", doctorRouter);
  app.use("/api/v1", operatorMetaRouter);
  app.use("/api/v1", adminRouter);
  app.use("/api/v1", adminDoctorsRouter);
  app.use("/api/v1", adminDepartmentsRouter);
  app.use("/api/v1", adminClinicsRouter);
  app.use("/api/v1", uploadRouter);
  app.use("/api/v1", slotRouter);
  app.use("/api/v1", appointmentRouter);
  app.use("/api/v1", paymentRouter);
  app.use("/api/v1", operatorRouter);
  app.use("/api/v1", aiRouter);
  app.use("/api/v1", wishlistRouter);
  app.use("/api/v1", invoiceRouter);
  app.use("/api/v1", supportRouter);

  // Canonical technical-challenge endpoints. These are the same controllers and
  // role guards used by the versioned application routes, not demo handlers.
  app.use("/api", publicRouter);
  app.use("/api", adminRouter);
  app.use("/api", adminDoctorsRouter);
  app.use("/api", slotRouter);
  app.use("/api", appointmentRouter);
  app.use("/api", operatorRouter);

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
    if (error instanceof AppError) {
      const body: ApiResponse<null> = {
        success: false,
        message: error.message,
        data: null,
        ...(error.details !== undefined ? { error: error.details } : {}),
      };
      res.status(error.statusCode).json(body);
      return;
    }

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
