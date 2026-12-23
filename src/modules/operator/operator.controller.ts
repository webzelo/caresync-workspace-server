import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";
import {
  getAppointmentDocumentData,
  getOperatorAnalytics,
  getOperatorAppointmentDetail,
  getOperatorDashboard,
  getOperatorReviews,
  listOperatorAppointments,
  markAttendance,
  saveConsultationNote,
  updateAppointmentStatus,
  upsertPrescription,
} from "./operator.service.js";
import type { AttendanceInput, ConsultationNoteInput, PrescriptionInput, StatusInput } from "./operator.schema.js";

function paramId(req: Request, name: string): string {
  const value = req.params[name];
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, `Missing ${name}`);
  return id;
}

function requireAuthUser(req: Request) {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  return auth;
}

export async function dashboard(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await getOperatorDashboard(auth.id), "Operator dashboard retrieved");
}

export async function appointments(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  sendSuccess(res, await listOperatorAppointments(auth.id, { status, date }), "Appointments retrieved");
}

export async function appointmentDetail(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await getOperatorAppointmentDetail(auth.id, paramId(req, "appointmentId")), "Appointment details retrieved");
}

export async function setStatus(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await updateAppointmentStatus(auth.id, paramId(req, "appointmentId"), req.body as StatusInput), "Appointment status updated");
}

export async function setAttendance(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await markAttendance(auth.id, paramId(req, "appointmentId"), req.body as AttendanceInput), "Attendance updated");
}

export async function setConsultationNote(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await saveConsultationNote(auth.id, paramId(req, "appointmentId"), req.body as ConsultationNoteInput), "Consultation note saved");
}

export async function createOrUpdatePrescription(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await upsertPrescription(auth.id, paramId(req, "appointmentId"), req.body as PrescriptionInput), "Prescription saved");
}

export async function analytics(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await getOperatorAnalytics(auth.id), "Analytics retrieved");
}

export async function reviews(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  sendSuccess(res, await getOperatorReviews(auth.id), "Reviews retrieved");
}

function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function consultationDocument(req: Request, res: Response) {
  const auth = requireAuthUser(req);
  const { doctor, appointment, prescriptions } = await getAppointmentDocumentData(auth.id, paramId(req, "appointmentId"));
  const rx = prescriptions[0] as { diagnosis?: string; advice?: string; medications?: Array<{ name: string; dosage: string; duration: string; instruction?: string }> } | undefined;
  const meds = (rx?.medications ?? [])
    .map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.dosage)}</td><td>${esc(m.duration)}</td><td>${esc(m.instruction ?? "")}</td></tr>`)
    .join("") || "<tr><td colspan='4'>No medications recorded.</td></tr>";
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Consultation ${esc(appointment.appointmentRef)}</title>
  <style>body{font-family:Arial,sans-serif;margin:40px;color:#111}.card{max-width:860px;border:1px solid #ddd;border-radius:12px;padding:24px}h1{margin:0 0 6px}table{width:100%;border-collapse:collapse;margin-top:10px}td,th{border-bottom:1px solid #eee;padding:8px;text-align:left;vertical-align:top}.muted{color:#555}</style></head>
  <body><div class="card"><h1>CareSync Consultation Document</h1><p class="muted">Doctor: ${esc(doctor.name)} · Appointment: ${esc(appointment.appointmentRef)}</p>
  <table><tr><th>Patient</th><td>${esc(appointment.patientName)} (${esc(appointment.patientEmail)})</td></tr>
  <tr><th>Date/Time</th><td>${esc(appointment.date)} ${esc(appointment.startTime)}-${esc(appointment.endTime)}</td></tr>
  <tr><th>Status</th><td>${esc(appointment.status)} / ${esc(appointment.attendanceStatus)}</td></tr>
  <tr><th>Symptoms</th><td>${esc(appointment.symptoms ?? "-")}</td></tr>
  <tr><th>Medical history note</th><td>${esc(appointment.medicalHistoryNote ?? "-")}</td></tr>
  <tr><th>Consultation note</th><td>${esc(appointment.consultationNote ?? "-")}</td></tr>
  <tr><th>Diagnosis</th><td>${esc(rx?.diagnosis ?? "-")}</td></tr>
  <tr><th>Advice</th><td>${esc(rx?.advice ?? "-")}</td></tr></table>
  <h3>Prescription</h3><table><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instruction</th></tr></thead><tbody>${meds}</tbody></table>
  <p class="muted" style="margin-top:20px">Informational record only; not a substitute for emergency care.</p></div></body></html>`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="consultation-${appointment.appointmentRef}.html"`);
  res.status(200).send(html);
}
