import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { attendanceSchema, consultationNoteSchema, operatorAppointmentIdParamSchema, operatorStatusSchema, prescriptionSchema } from "./operator.schema.js";
import { analytics, appointmentDetail, appointments, consultationDocument, createOrUpdatePrescription, dashboard, reviews, setAttendance, setConsultationNote, setStatus } from "./operator.controller.js";

export const operatorRouter = Router();
const op = [requireAuth, requireRole("OPERATOR")] as const;

operatorRouter.get("/operator/dashboard", ...op, asyncHandler(dashboard));
operatorRouter.get("/operator/analytics", ...op, asyncHandler(analytics));
operatorRouter.get("/analytics/operator", ...op, asyncHandler(analytics));
operatorRouter.get("/operator/reviews", ...op, asyncHandler(reviews));
operatorRouter.get("/operator/queue", ...op, asyncHandler(appointments)); // supports ?status=&date=
operatorRouter.get("/operator/schedule", ...op, asyncHandler(appointments));
operatorRouter.get("/operator/appointments/:appointmentId", ...op, validateParams(operatorAppointmentIdParamSchema), asyncHandler(appointmentDetail));
operatorRouter.patch("/operator/appointments/:appointmentId/status", ...op, validateParams(operatorAppointmentIdParamSchema), validateBody(operatorStatusSchema), asyncHandler(setStatus));
operatorRouter.patch("/operator/appointments/:appointmentId/attendance", ...op, validateParams(operatorAppointmentIdParamSchema), validateBody(attendanceSchema), asyncHandler(setAttendance));
operatorRouter.patch("/operator/appointments/:appointmentId/note", ...op, validateParams(operatorAppointmentIdParamSchema), validateBody(consultationNoteSchema), asyncHandler(setConsultationNote));
operatorRouter.put("/operator/appointments/:appointmentId/prescription", ...op, validateParams(operatorAppointmentIdParamSchema), validateBody(prescriptionSchema), asyncHandler(createOrUpdatePrescription));
operatorRouter.get("/operator/appointments/:appointmentId/document", ...op, validateParams(operatorAppointmentIdParamSchema), asyncHandler(consultationDocument));

