import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import {
  getDoctorProfileById,
  listDoctorApplications,
  setDoctorActiveStatus,
  verifyDoctorProfile,
} from "../doctors/doctor.service.js";
import { createSpecialistByAdmin } from "./admin.service.js";
import { adminCreateSpecialistSchema } from "./admin.schema.js";
import type { z } from "zod";
import { adminSuspendDoctorSchema, adminVerifyDoctorSchema } from "../doctors/doctor.schema.js";
import { AppError } from "../../utils/app-error.js";

function getDoctorId(req: Request): string {
  const value = req.params.doctorId;
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, "Doctor id is required");
  return id;
}

export async function listDoctors(req: Request, res: Response): Promise<void> {
  const status = req.query.status;
  const allowed = ["PENDING", "APPROVED", "REJECTED"] as const;
  const normalized = typeof status === "string" && (allowed as readonly string[]).includes(status)
    ? (status as (typeof allowed)[number])
    : undefined;
  const doctors = await listDoctorApplications(normalized);
  sendSuccess(res, doctors, "Doctor applications retrieved");
}

export async function getDoctor(req: Request, res: Response): Promise<void> {
  const doctor = await getDoctorProfileById(getDoctorId(req));
  sendSuccess(res, doctor, "Doctor profile retrieved");
}

export async function verifyDoctor(req: Request, res: Response): Promise<void> {
  const payload = req.body as z.infer<typeof adminVerifyDoctorSchema>;
  const doctor = await verifyDoctorProfile(getDoctorId(req), payload);
  sendSuccess(res, doctor, payload.action === "APPROVE" ? "Doctor approved" : "Doctor rejected");
}

export async function suspendDoctor(req: Request, res: Response): Promise<void> {
  const payload = req.body as z.infer<typeof adminSuspendDoctorSchema>;
  const doctor = await setDoctorActiveStatus(getDoctorId(req), payload.isActive, payload.reason);
  sendSuccess(res, doctor, payload.isActive ? "Doctor account reactivated" : "Doctor account suspended");
}

export async function createSpecialist(req: Request, res: Response): Promise<void> {
  const payload = adminCreateSpecialistSchema.parse(req.body);
  const result = await createSpecialistByAdmin(payload);
  sendSuccess(res, result, "Specialist created. Share the temporary password securely; it is shown only once.", 201);
}
