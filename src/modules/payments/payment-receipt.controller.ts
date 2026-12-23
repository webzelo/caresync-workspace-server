import type { Request, Response } from "express";
import { Types } from "mongoose";
import { AppointmentModel, PaymentModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";

function paramId(req: Request, name: string): string {
  const value = req.params[name];
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, `Missing ${name}`);
  return id;
}

function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function getMyPaymentReceipt(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  const paymentId = paramId(req, "paymentId");
  if (!Types.ObjectId.isValid(paymentId)) throw new AppError(400, "Invalid payment id");

  const payment = await PaymentModel.findById(paymentId).lean();
  if (!payment || payment.patientId !== auth.id) throw new AppError(404, "Payment not found.");

  const appointment = await AppointmentModel.findById(payment.appointmentId).lean();
  const html = `<!doctype html>
<html><head><meta charset="utf-8"/><title>CareSync Receipt ${esc(payment.transactionId)}</title>
<style>body{font-family:Arial,sans-serif;margin:40px;color:#111} .card{max-width:720px;border:1px solid #ddd;border-radius:12px;padding:24px} h1{margin:0 0 8px;font-size:24px} .muted{color:#555} table{width:100%;border-collapse:collapse;margin-top:16px} td{padding:8px 0;border-bottom:1px solid #eee} .total{font-weight:700;font-size:18px} .badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#eef6ff} @media print{body{margin:0}.card{border:none}}</style>
</head><body><div class="card">
<h1>CareSync Payment Receipt</h1>
<p class="muted">Receipt for consultation payment. For support, contact CareSync.</p>
<p><span class="badge">Status: ${esc(payment.status)}</span></p>
<table>
<tr><td>Transaction ID</td><td>${esc(payment.transactionId)}</td></tr>
<tr><td>Payment ID</td><td>${esc(String(payment._id))}</td></tr>
<tr><td>Patient ID</td><td>${esc(payment.patientId)}</td></tr>
<tr><td>Appointment Ref</td><td>${esc(appointment?.appointmentRef ?? "")}</td></tr>
<tr><td>Appointment Date</td><td>${esc(appointment?.date ?? "")} ${esc(appointment?.startTime ?? "")}</td></tr>
<tr><td>Gateway</td><td>${esc(payment.gateway)}</td></tr>
<tr><td>Created</td><td>${esc(payment.createdAt?.toISOString?.() ?? "")}</td></tr>
<tr><td>Paid At</td><td>${esc(payment.paidAt?.toISOString?.() ?? "-")}</td></tr>
<tr><td class="total">Amount</td><td class="total">${esc(payment.amount)} ${esc(payment.currency)}</td></tr>
</table>
<p class="muted" style="margin-top:20px">This is a system-generated receipt. Medical guidance is informational and not a substitute for professional diagnosis.</p>
</div><script>window.print()</script></body></html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="caresync-receipt-${payment.transactionId}.html"`);
  res.status(200).send(html);
}
