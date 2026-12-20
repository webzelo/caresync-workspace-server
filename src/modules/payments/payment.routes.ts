import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { getMyPaymentById, getMyPayments } from "./payment.controller.js";
import { getMyPaymentReceipt } from "./payment-receipt.controller.js";

export const paymentRouter = Router();

paymentRouter.get("/payments/me", requireAuth, requireRole("USER"), asyncHandler(getMyPayments));
paymentRouter.get("/payments/me/:paymentId", requireAuth, requireRole("USER"), asyncHandler(getMyPaymentById));
paymentRouter.get("/payments/me/:paymentId/receipt", requireAuth, requireRole("USER"), asyncHandler(getMyPaymentReceipt));
