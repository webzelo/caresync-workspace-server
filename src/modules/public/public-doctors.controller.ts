import type { Request, Response } from "express";
import { sendError, sendPaginated, sendSuccess } from "../../utils/http-response.js";
import {
  doctorIdParamSchema,
  doctorSearchQuerySchema,
  findPublicDoctorById,
  searchDoctorProfiles,
} from "./public-doctors.service.js";

export async function searchPublicDoctors(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = doctorSearchQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid search filters",
      data: null,
      error: parsed.error.flatten(),
    });
    return;
  }

  const { page, limit } = parsed.data;
  const { doctors, total } = await searchDoctorProfiles(parsed.data);

  sendPaginated(
    res,
    doctors,
    { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    "Doctors retrieved",
  );
}

export async function getPublicDoctorById(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = doctorIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    sendError(res, 400, "Invalid doctor ID", parsed.error.flatten());
    return;
  }

  const doctor = await findPublicDoctorById(parsed.data.doctorId);
  if (!doctor) {
    sendError(res, 404, "Doctor not found");
    return;
  }

  sendSuccess(res, doctor, "Doctor retrieved successfully");
}
