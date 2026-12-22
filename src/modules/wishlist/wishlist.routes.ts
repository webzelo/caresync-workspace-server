import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { deleteSavedDoctor, getSavedDoctors, postSavedDoctor } from "./wishlist.controller.js";
import { wishlistDoctorParamSchema } from "./wishlist.schema.js";

export const wishlistRouter = Router();

wishlistRouter.get("/wishlist", requireAuth, requireRole("USER"), asyncHandler(getSavedDoctors));
wishlistRouter.post(
  "/wishlist/:doctorId",
  requireAuth,
  requireRole("USER"),
  validateParams(wishlistDoctorParamSchema),
  asyncHandler(postSavedDoctor),
);
wishlistRouter.delete(
  "/wishlist/:doctorId",
  requireAuth,
  requireRole("USER"),
  validateParams(wishlistDoctorParamSchema),
  asyncHandler(deleteSavedDoctor),
);
