import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { getMe, updateMe } from "./auth.controller.js";
import { sendSuccess } from "../../utils/http-response.js";

export const authRouter = Router();

authRouter.get("/me", requireAuth, getMe);
authRouter.patch("/me", requireAuth, updateMe);

// Example protected routes for role checks (no business logic yet).
authRouter.get("/admin/ping", requireAuth, requireRole("ADMIN"), (_req, res) => {
  sendSuccess(res, { ok: true }, "Admin access granted");
});

authRouter.get("/operator/ping", requireAuth, requireRole("OPERATOR"), (_req, res) => {
  sendSuccess(res, { ok: true }, "Operator access granted");
});
