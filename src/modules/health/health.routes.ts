import { Router } from "express";
import { databaseHealthCheck, healthCheck } from "./health.controller.js";

export const healthRouter = Router();

healthRouter.get("/", healthCheck);
healthRouter.get("/database", databaseHealthCheck);
