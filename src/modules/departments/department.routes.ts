import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { createDepartment, departmentBodySchema, departmentIdParamSchema, departmentUpdateSchema, listDepartmentsAdmin, updateDepartment } from "./department.controller.js";

export const adminDepartmentsRouter = Router();
const adminOnly = [requireAuth, requireRole("ADMIN")] as const;
adminDepartmentsRouter.get("/admin/departments", ...adminOnly, asyncHandler(listDepartmentsAdmin));
adminDepartmentsRouter.post("/admin/departments", ...adminOnly, validateBody(departmentBodySchema), asyncHandler(createDepartment));
adminDepartmentsRouter.patch("/admin/departments/:id", ...adminOnly, validateParams(departmentIdParamSchema), validateBody(departmentUpdateSchema), asyncHandler(updateDepartment));
