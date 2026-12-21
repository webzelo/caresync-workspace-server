import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";
import {
  getPaymentStatusForPatient,
  handleSslcommerzCancel,
  handleSslcommerzFail,
  handleSslcommerzIpn,
  handleSslcommerzSuccess,
  initiateAppointmentPayment,
} from "./payment.service.js";
import { getMyPayment, listMyPayments } from "./payment.query.service.js";

function paramId(req: Request, name: string): string {
  const value = req.params[name];
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, `Missing ${name}`);
  return id;
}

function safeText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 120) : fallback;
}

function getClientBaseUrl(): string {
  return (process.env.CLIENT_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

function fallbackRedirect(kind: "success" | "fail" | "cancel", req: Request, reason?: string): string {
  const q = req.method === "GET" ? (req.query as Record<string, unknown>) : (req.body as Record<string, unknown>);
  const transactionId = typeof q?.tran_id === "string" ? q.tran_id : undefined;
  const appointmentId = typeof q?.value_a === "string" ? q.value_a : undefined;
  const url = new URL(`${getClientBaseUrl()}/payment/${kind}`);
  if (transactionId) url.searchParams.set("transactionId", transactionId);
  if (appointmentId) url.searchParams.set("appointmentId", appointmentId);
  if (reason) url.searchParams.set("reason", reason);
  return url.toString();
}

export async function getMyPayments(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(res, await listMyPayments(auth.id), "Payments retrieved");
}

export async function getMyPaymentById(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(res, await getMyPayment(auth.id, paramId(req, "paymentId")), "Payment retrieved");
}

export async function initiatePayment(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const appointmentId = typeof req.body?.appointmentId === "string" ? req.body.appointmentId : "";
  const result = await initiateAppointmentPayment(
    { id: auth.id, name: auth.name, email: auth.email },
    appointmentId,
  );
  sendSuccess(res, result, result.alreadyPaid ? "Appointment is already paid" : "Payment session created", 201);
}

export async function sslcommerzSuccess(req: Request, res: Response): Promise<void> {
  try {
    const { redirectUrl } = await handleSslcommerzSuccess(req.body, req.query);
    res.redirect(302, redirectUrl);
  } catch (error) {
    const reason = error instanceof AppError ? error.message : "Payment verification failed";
    res.redirect(302, fallbackRedirect("fail", req, safeText(reason, "Payment verification failed")));
  }
}

export async function sslcommerzFail(req: Request, res: Response): Promise<void> {
  try {
    const { redirectUrl } = await handleSslcommerzFail(req.body, req.query);
    res.redirect(302, redirectUrl);
  } catch {
    res.redirect(302, fallbackRedirect("fail", req, "Payment failed"));
  }
}

export async function sslcommerzCancel(req: Request, res: Response): Promise<void> {
  try {
    const { redirectUrl } = await handleSslcommerzCancel(req.body, req.query);
    res.redirect(302, redirectUrl);
  } catch {
    res.redirect(302, fallbackRedirect("cancel", req, "Payment cancelled"));
  }
}

export async function sslcommerzIpn(req: Request, res: Response): Promise<void> {
  try {
    const result = await handleSslcommerzIpn(req.body, req.query);
    sendSuccess(res, result, "IPN processed");
  } catch (error) {
    // Acknowledge receipt to stop retries storm where appropriate, but include failure.
    const message = error instanceof AppError ? error.message : "IPN processing failed";
    res.status(200).json({ success: false, message });
  }
}

export async function getMyPaymentStatus(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(
    res,
    await getPaymentStatusForPatient(auth.id, paramId(req, "paymentId")),
    "Payment status retrieved",
  );
}
