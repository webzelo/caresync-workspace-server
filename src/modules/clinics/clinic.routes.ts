import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { clinicBodySchema, clinicIdParamSchema, clinicUpdateSchema, createClinic, listClinicsAdmin, updateClinic } from "./clinic.controller.js";

export const adminClinicsRouter = Router();
const adminOnly = [requireAuth, requireRole("ADMIN")] as const;
adminClinicsRouter.get("/admin/clinics", ...adminOnly, asyncHandler(listClinicsAdmin));
adminClinicsRouter.post("/admin/clinics", ...adminOnly, validateBody(clinicBodySchema), asyncHandler(createClinic));
adminClinicsRouter.patch("/admin/clinics/:id", ...adminOnly, validateParams(clinicIdParamSchema), validateBody(clinicUpdateSchema), asyncHandler(updateClinic));
