import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { appointmentIdParamSchema } from "../appointments/appointment.schema.js";
import { getAppointmentInvoice } from "./invoice.controller.js";

export const invoiceRouter = Router();

invoiceRouter.get(
  "/appointments/me/:appointmentId/invoice",
  requireAuth,
  requireRole("USER"),
  validateParams(appointmentIdParamSchema),
  asyncHandler(getAppointmentInvoice),
);
