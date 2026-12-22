import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { createSlot, listDoctorSlotsPublic, listMyDoctorSlots, removeSlot, updateSlot } from "./slot.controller.js";
import { createSlotSchema, doctorIdParamSchema, slotIdParamSchema, updateSlotSchema } from "./slot.schema.js";

export const slotRouter = Router();
const operatorOnly = [requireAuth, requireRole("OPERATOR")] as const;

slotRouter.post("/operator/slots", ...operatorOnly, validateBody(createSlotSchema), asyncHandler(createSlot));
slotRouter.get("/operator/slots", ...operatorOnly, asyncHandler(listMyDoctorSlots));
slotRouter.patch("/operator/slots/:slotId", ...operatorOnly, validateParams(slotIdParamSchema), validateBody(updateSlotSchema), asyncHandler(updateSlot));
slotRouter.delete("/operator/slots/:slotId", ...operatorOnly, validateParams(slotIdParamSchema), asyncHandler(removeSlot));

// Canonical role-guarded slot endpoints used by the technical challenge contract.
slotRouter.post("/slots", ...operatorOnly, validateBody(createSlotSchema), asyncHandler(createSlot));
slotRouter.get("/slots", ...operatorOnly, asyncHandler(listMyDoctorSlots));
slotRouter.patch("/slots/:slotId", ...operatorOnly, validateParams(slotIdParamSchema), validateBody(updateSlotSchema), asyncHandler(updateSlot));
slotRouter.delete("/slots/:slotId", ...operatorOnly, validateParams(slotIdParamSchema), asyncHandler(removeSlot));

// public: browse available slots for a doctor
slotRouter.get("/doctors/:doctorId/slots", validateParams(doctorIdParamSchema), asyncHandler(listDoctorSlotsPublic));
slotRouter.get("/slots/doctor/:doctorId", validateParams(doctorIdParamSchema), asyncHandler(listDoctorSlotsPublic));
