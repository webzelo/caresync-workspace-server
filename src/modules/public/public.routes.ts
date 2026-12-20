
import { Router } from "express";
import {
  getFeaturedDoctors,
  getPublicDepartments,
  getPublicStatistics,
  getPublicTestimonials,
} from "./public.controller.js";

export const publicRouter = Router();

publicRouter.get("/doctors/featured", getFeaturedDoctors);
publicRouter.get("/departments", getPublicDepartments);
publicRouter.get("/public/statistics", getPublicStatistics);
publicRouter.get("/public/testimonials", getPublicTestimonials);
