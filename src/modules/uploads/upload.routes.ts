import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { uploadImageToImgbb } from "./upload.controller.js";

export const uploadRouter = Router();
uploadRouter.post("/uploads/image", requireAuth, requireRole("OPERATOR", "ADMIN"), asyncHandler(uploadImageToImgbb));
