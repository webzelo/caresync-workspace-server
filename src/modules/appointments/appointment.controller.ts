import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";
import { bookAppointment, cancelMyAppointment, getMyAppointment, listDoctorAppointments, listMyAppointments, updateAppointmentStatusForDoctor } from "./appointment.service.js";
import type { BookAppointmentInput } from "./appointment.schema.js";

function paramId(req: Request, name: string): string {
  const value = req.params[name];
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, `Missing ${name}`);
  return id;
}

export async function createAppointment(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const appointment = await bookAppointment({ id: auth.id, name: auth.name, email: auth.email }, req.body as BookAppointmentInput);
  sendSuccess(res, appointment, "Appointment request submitted", 201);
}

export async function getMyAppointments(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  sendSuccess(res, await listMyAppointments(auth.id, status), "Appointments retrieved");
}

export async function getMyAppointmentById(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(res, await getMyAppointment(auth.id, paramId(req, "appointmentId")), "Appointment retrieved");
}

export async function getDoctorAppointments(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(res, await listDoctorAppointments(auth.id), "Appointments retrieved");
}

export async function patchDoctorAppointmentStatus(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const body = req.body as { status: "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"; cancelReason?: string };
  const appt = await updateAppointmentStatusForDoctor(auth.id, paramId(req, "appointmentId"), body.status, body.cancelReason);
  sendSuccess(res, appt, "Appointment status updated");
}

export async function cancelAppointment(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const reason = typeof (req.body as { reason?: unknown })?.reason === "string" ? (req.body as { reason: string }).reason : undefined;
  const appt = await cancelMyAppointment(auth.id, paramId(req, "appointmentId"), reason);
  sendSuccess(res, appt, "Appointment cancelled");
}
