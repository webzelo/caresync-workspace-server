import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ClinicModel, DepartmentModel } from "../../models/index.js";
import { sendSuccess } from "../../utils/http-response.js";
import type { Request, Response } from "express";

export const operatorMetaRouter = Router();
const operatorOnly = [requireAuth, requireRole("OPERATOR")] as const;

operatorMetaRouter.get("/operator/meta/departments", ...operatorOnly, asyncHandler(async (_req: Request, res: Response) => {
  const items = await DepartmentModel.find({ isActive: true }).sort({ name: 1 }).select("name slug").lean();
  sendSuccess(res, items, "Departments retrieved");
}));

operatorMetaRouter.get("/operator/meta/clinics", ...operatorOnly, asyncHandler(async (_req: Request, res: Response) => {
  const items = await ClinicModel.find({ isActive: true }).sort({ name: 1 }).select("name slug address").lean();
  sendSuccess(res, items, "Clinics retrieved");
}));
