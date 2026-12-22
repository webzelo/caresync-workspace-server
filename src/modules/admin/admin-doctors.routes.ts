import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { adminSuspendDoctorSchema, adminVerifyDoctorSchema, doctorIdParamSchema } from "../doctors/doctor.schema.js";
import { adminCreateSpecialistSchema } from "./admin.schema.js";
import { createSpecialist, getDoctor, listDoctors, suspendDoctor, verifyDoctor } from "./admin-doctors.controller.js";

export const adminDoctorsRouter = Router();
const adminOnly = [requireAuth, requireRole("ADMIN")] as const;

adminDoctorsRouter.get("/admin/doctors", ...adminOnly, asyncHandler(listDoctors));
adminDoctorsRouter.post("/admin/doctors", ...adminOnly, validateBody(adminCreateSpecialistSchema), asyncHandler(createSpecialist));
adminDoctorsRouter.get("/admin/doctors/:doctorId", ...adminOnly, validateParams(doctorIdParamSchema), asyncHandler(getDoctor));
adminDoctorsRouter.patch(
  "/admin/doctors/:doctorId/verify",
  ...adminOnly,
  validateParams(doctorIdParamSchema),
  validateBody(adminVerifyDoctorSchema),
  asyncHandler(verifyDoctor),
);
adminDoctorsRouter.patch(
  "/admin/doctors/:doctorId/status",
  ...adminOnly,
  validateParams(doctorIdParamSchema),
  validateBody(adminSuspendDoctorSchema),
  asyncHandler(suspendDoctor),
);
