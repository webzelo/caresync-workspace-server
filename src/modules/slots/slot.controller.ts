import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";
import { createSlotForOperator, deleteMySlot, listMySlots, listPublicSlotsForDoctor, updateMySlot } from "./slot.service.js";
import type { CreateSlotInput, UpdateSlotInput } from "./slot.schema.js";

function paramId(req: Request, name: string): string {
  const value = req.params[name];
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, `Missing ${name}`);
  return id;
}

export async function createSlot(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const slot = await createSlotForOperator(auth.id, req.body as CreateSlotInput);
  sendSuccess(res, slot, "Slot created", 201);
}

export async function listMyDoctorSlots(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const slots = await listMySlots(auth.id);
  sendSuccess(res, slots, "Slots retrieved");
}

export async function updateSlot(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const slot = await updateMySlot(auth.id, paramId(req, "slotId"), req.body as UpdateSlotInput);
  sendSuccess(res, slot, "Slot updated");
}

export async function removeSlot(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const result = await deleteMySlot(auth.id, paramId(req, "slotId"));
  sendSuccess(res, result, "Slot removed");
}

export async function listDoctorSlotsPublic(req: Request, res: Response): Promise<void> {
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  const slots = await listPublicSlotsForDoctor(paramId(req, "doctorId"), date);
  sendSuccess(res, slots, "Available slots retrieved");
}
