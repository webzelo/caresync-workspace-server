import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";
import {
  createMyDoctorProfile,
  getMyDoctorProfile,
  updateMyDoctorProfile,
} from "./doctor.service.js";
import type { CreateDoctorProfileInput, UpdateDoctorProfileInput } from "./doctor.schema.js";

export async function getMyProfile(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");

  const profile = await getMyDoctorProfile(auth.id);
  sendSuccess(res, profile, profile ? "Doctor profile retrieved" : "No doctor profile found");
}

export async function createMyProfile(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");

  const payload = req.body as CreateDoctorProfileInput;
  const profile = await createMyDoctorProfile(auth.id, auth.email ?? `${auth.id}@local.invalid`, payload);
  sendSuccess(res, profile, "Doctor profile submitted for verification", 201);
}

export async function updateMyProfile(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");

  const payload = req.body as UpdateDoctorProfileInput;
  const profile = await updateMyDoctorProfile(auth.id, payload);
  sendSuccess(res, profile, "Doctor profile updated and resubmitted for verification");
}
