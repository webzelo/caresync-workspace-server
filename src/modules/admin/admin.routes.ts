import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  adminIdParamSchema,
  adminListQuerySchema,
  appointmentListQuerySchema,
  doctorListQuerySchema,
  setRoleSchema,
  setUserActiveSchema,
  transactionListQuerySchema,
  userListQuerySchema,
} from "./admin.schema.js";
import {
  appointments,
  clinics,
  departments,
  doctors,
  overview,
  transactions,
  updateUserActive,
  updateUserRole,
  users,
} from "./admin.controller.js";

export const adminRouter = Router();
const adminOnly = [requireAuth, requireRole("ADMIN")] as const;

adminRouter.get("/admin/overview", ...adminOnly, asyncHandler(overview));

adminRouter.get(
  "/admin/management/doctors",
  ...adminOnly,
  validateQuery(doctorListQuerySchema),
  asyncHandler(doctors),
);
adminRouter.get(
  "/admin/users",
  ...adminOnly,
  validateQuery(userListQuerySchema),
  asyncHandler(users),
);
adminRouter.patch(
  "/admin/users/:id/role",
  ...adminOnly,
  validateParams(adminIdParamSchema),
  validateBody(setRoleSchema),
  asyncHandler(updateUserRole),
);
adminRouter.patch(
  "/admin/users/:id/status",
  ...adminOnly,
  validateParams(adminIdParamSchema),
  validateBody(setUserActiveSchema),
  asyncHandler(updateUserActive),
);

adminRouter.get(
  "/admin/appointments",
  ...adminOnly,
  validateQuery(appointmentListQuerySchema),
  asyncHandler(appointments),
);
adminRouter.get(
  "/admin/transactions",
  ...adminOnly,
  validateQuery(transactionListQuerySchema),
  asyncHandler(transactions),
);
adminRouter.get(
  "/admin/management/departments",
  ...adminOnly,
  validateQuery(adminListQuerySchema),
  asyncHandler(departments),
);
adminRouter.get(
  "/admin/management/clinics",
  ...adminOnly,
  validateQuery(adminListQuerySchema),
  asyncHandler(clinics),
);
