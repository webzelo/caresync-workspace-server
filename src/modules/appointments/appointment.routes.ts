import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { appointmentIdParamSchema, bookAppointmentSchema, updateAppointmentStatusSchema } from "./appointment.schema.js";
import { cancelAppointment, createAppointment, getDoctorAppointments, getMyAppointmentById, getMyAppointments, patchDoctorAppointmentStatus } from "./appointment.controller.js";

export const appointmentRouter = Router();

appointmentRouter.post("/appointments", requireAuth, requireRole("USER"), validateBody(bookAppointmentSchema), asyncHandler(createAppointment));
appointmentRouter.get("/appointments/me", requireAuth, requireRole("USER"), asyncHandler(getMyAppointments));
appointmentRouter.get("/appointments/me/:appointmentId", requireAuth, requireRole("USER"), validateParams(appointmentIdParamSchema), asyncHandler(getMyAppointmentById));
appointmentRouter.patch("/appointments/me/:appointmentId/cancel", requireAuth, requireRole("USER"), validateParams(appointmentIdParamSchema), asyncHandler(cancelAppointment));

appointmentRouter.get("/operator/appointments", requireAuth, requireRole("OPERATOR"), asyncHandler(getDoctorAppointments));
appointmentRouter.patch(
  "/operator/appointments/:appointmentId/status",
  requireAuth,
  requireRole("OPERATOR"),
  validateParams(appointmentIdParamSchema),
  validateBody(updateAppointmentStatusSchema),
  asyncHandler(patchDoctorAppointmentStatus),
);
