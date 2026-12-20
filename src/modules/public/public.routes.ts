import { Router } from "express";
import {
  getPublicDepartments,
  getPublicStatistics,
  getPublicTestimonials,
} from "./public.controller.js";
import { getFeaturedDoctors } from "./public.controller.js";
import { searchPublicDoctors } from "./public-doctors.controller.js";

export const publicRouter = Router();

publicRouter.get("/doctors/featured", getFeaturedDoctors);
publicRouter.get("/doctors/search", searchPublicDoctors);
publicRouter.get("/departments", getPublicDepartments);
publicRouter.get("/public/statistics", getPublicStatistics);
publicRouter.get("/public/testimonials", getPublicTestimonials);
