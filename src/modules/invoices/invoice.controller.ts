import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import { generateAppointmentInvoice } from "./invoice.service.js";

export async function getAppointmentInvoice(req: Request, res: Response): Promise<void> {
  const patientId = req.authUser?.id;
  if (!patientId) throw new AppError(401, "Authentication required");
  const value = req.params.appointmentId;
  const appointmentId = Array.isArray(value) ? value[0] : value;
  if (!appointmentId) throw new AppError(400, "Missing appointmentId");

  const { buffer, filename } = await generateAppointmentInvoice(patientId, appointmentId);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(buffer);
}
