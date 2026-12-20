import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { createDoctorProfileSchema, updateDoctorProfileSchema } from "./doctor.schema.js";
import { createMyProfile, getMyProfile, updateMyProfile } from "./doctor.controller.js";

export const doctorRouter = Router();

doctorRouter.get("/me/doctor-profile", requireAuth, requireRole("OPERATOR"), asyncHandler(getMyProfile));
doctorRouter.post(
  "/me/doctor-profile",
  requireAuth,
  requireRole("OPERATOR"),
  validateBody(createDoctorProfileSchema),
  asyncHandler(createMyProfile),
);
doctorRouter.patch(
  "/me/doctor-profile",
  requireAuth,
  requireRole("OPERATOR"),
  validateBody(updateDoctorProfileSchema),
  asyncHandler(updateMyProfile),
);
