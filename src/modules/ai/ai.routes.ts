import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { AppError } from "../../utils/app-error.js";
import { aiChatSchema } from "./ai.schema.js";
import { postAiChat } from "./ai.controller.js";

export const aiRouter = Router();

type RateEntry = { count: number; resetAt: number };
const hits = new Map<string, RateEntry>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 12;

function aiRateLimit(req: import("express").Request, _res: import("express").Response, next: import("express").NextFunction): void {
  const key = req.authUser?.id ?? req.ip ?? "anonymous";
  const now = Date.now();
  const entry = hits.get(key);

  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }

  if (entry.count >= MAX_REQUESTS) {
    next(new AppError(429, "Too many AI requests. Please wait a few minutes before trying again."));
    return;
  }

  entry.count += 1;
  next();
}

aiRouter.post("/ai/chat", requireAuth, aiRateLimit, validateBody(aiChatSchema), asyncHandler(postAiChat));
