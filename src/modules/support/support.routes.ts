import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateQuery } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { AppError } from "../../utils/app-error.js";
import { createSupportTicketSchema, listSupportTicketsQuerySchema } from "./support.schema.js";
import { getSupportTickets, postSupportTicket } from "./support.controller.js";

export const supportRouter = Router();

type RateEntry = { count: number; resetAt: number };
const hits = new Map<string, RateEntry>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 5;

function supportRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const key = req.ip ?? "anonymous";
  const now = Date.now();
  const entry = hits.get(key);

  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }

  if (entry.count >= MAX_REQUESTS) {
    next(new AppError(429, "Too many support requests. Please try again later."));
    return;
  }

  entry.count += 1;
  next();
}

supportRouter.post(
  "/support-tickets",
  supportRateLimit,
  validateBody(createSupportTicketSchema),
  asyncHandler(postSupportTicket),
);

supportRouter.get(
  "/admin/support-tickets",
  requireAuth,
  requireRole("ADMIN"),
  validateQuery(listSupportTicketsQuerySchema),
  asyncHandler(getSupportTickets),
);
