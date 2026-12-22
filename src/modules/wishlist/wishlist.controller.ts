import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import { sendPaginated, sendSuccess } from "../../utils/http-response.js";
import { wishlistListQuerySchema } from "./wishlist.schema.js";
import { addSavedDoctor, listSavedDoctors, removeSavedDoctor } from "./wishlist.service.js";

function authId(req: Request): string {
  const id = req.authUser?.id;
  if (!id) throw new AppError(401, "Authentication required");
  return id;
}

function doctorId(req: Request): string {
  const value = req.params.doctorId;
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, "Missing doctorId");
  return id;
}

export async function getSavedDoctors(req: Request, res: Response): Promise<void> {
  const parsed = wishlistListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(400, "Invalid query parameters", parsed.error.flatten());
  }
  const result = await listSavedDoctors(authId(req), parsed.data);
  sendPaginated(res, result.items, result.meta, "Saved specialists retrieved");
}

export async function postSavedDoctor(req: Request, res: Response): Promise<void> {
  const result = await addSavedDoctor(authId(req), doctorId(req));
  sendSuccess(res, result, "Specialist saved", 201);
}

export async function deleteSavedDoctor(req: Request, res: Response): Promise<void> {
  const result = await removeSavedDoctor(authId(req), doctorId(req));
  sendSuccess(res, result, "Specialist removed from saved list");
}
