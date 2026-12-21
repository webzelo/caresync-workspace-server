import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  getMyPaymentById,
  getMyPaymentStatus,
  getMyPayments,
  initiatePayment,
  sslcommerzCancel,
  sslcommerzFail,
  sslcommerzIpn,
  sslcommerzSuccess,
} from "./payment.controller.js";
import { getMyPaymentReceipt } from "./payment-receipt.controller.js";
import { initiatePaymentSchema } from "./payment.schema.js";

export const paymentRouter = Router();

// Patient-owned payment APIs
paymentRouter.post(
  "/payments/initiate",
  requireAuth,
  requireRole("USER"),
  validateBody(initiatePaymentSchema),
  asyncHandler(initiatePayment),
);
paymentRouter.get("/payments/me", requireAuth, requireRole("USER"), asyncHandler(getMyPayments));
paymentRouter.get("/payments/me/:paymentId", requireAuth, requireRole("USER"), asyncHandler(getMyPaymentById));
paymentRouter.get("/payments/me/:paymentId/status", requireAuth, requireRole("USER"), asyncHandler(getMyPaymentStatus));
paymentRouter.get("/payments/me/:paymentId/receipt", requireAuth, requireRole("USER"), asyncHandler(getMyPaymentReceipt));

// SSLCommerz gateway callbacks (server-to-gateway/browser return; no auth, verified server-side)
paymentRouter.post("/payments/sslcommerz/success", asyncHandler(sslcommerzSuccess));
paymentRouter.post("/payments/sslcommerz/fail", asyncHandler(sslcommerzFail));
paymentRouter.post("/payments/sslcommerz/cancel", asyncHandler(sslcommerzCancel));
paymentRouter.post("/payments/sslcommerz/ipn", asyncHandler(sslcommerzIpn));
// Some gateway/browser flows may use GET; support both safely.
paymentRouter.get("/payments/sslcommerz/success", asyncHandler(sslcommerzSuccess));
paymentRouter.get("/payments/sslcommerz/fail", asyncHandler(sslcommerzFail));
paymentRouter.get("/payments/sslcommerz/cancel", asyncHandler(sslcommerzCancel));
