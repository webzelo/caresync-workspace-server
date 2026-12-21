import mongoose, { Types } from "mongoose";
import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { AppointmentModel, PaymentModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import {
  getClientBaseUrl,
  getServerBaseUrl,
  initiateSslcommerzSession,
  isSslcommerzValidStatus,
  validateSslcommerzTransaction,
  type SslcommerzValidationResponse,
} from "./sslcommerz.service.js";

type AnyRecord = Record<string, unknown>;

const FAILED_STATUSES = new Set(["FAILED", "CANCELLED"]);

function makeTransactionId() {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `CS-${stamp}-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
}

async function hasTransactionSupport(): Promise<boolean> {
  try {
    const admin = mongoose.connection.db?.admin();
    if (!admin) return false;
    const info = await admin.command({ hello: 1 });
    return Boolean((info as { setName?: string }).setName);
  } catch {
    return false;
  }
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function normalizeCurrency(value: unknown): string | undefined {
  const s = asString(value);
  return s ? s.toUpperCase() : undefined;
}

function pickPayload(payload: AnyRecord, key: string): unknown {
  return payload[key] ?? payload[key.toLowerCase()] ?? payload[key.toUpperCase()];
}

function getCallbackPayload(reqBody: unknown, reqQuery: unknown): AnyRecord {
  const body = (reqBody && typeof reqBody === "object" ? reqBody : {}) as AnyRecord;
  const query = (reqQuery && typeof reqQuery === "object" ? reqQuery : {}) as AnyRecord;
  return { ...query, ...body };
}

function resolveClientResultUrl(kind: "success" | "fail" | "cancel", params: {
  transactionId?: string;
  appointmentId?: string;
  paymentId?: string;
  reason?: string;
}) {
  const url = new URL(`${getClientBaseUrl()}/payment/${kind}`);
  if (params.transactionId) url.searchParams.set("transactionId", params.transactionId);
  if (params.appointmentId) url.searchParams.set("appointmentId", params.appointmentId);
  if (params.paymentId) url.searchParams.set("paymentId", params.paymentId);
  if (params.reason) url.searchParams.set("reason", params.reason);
  return url.toString();
}

function ensureSslcommerzConfigured() {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    throw new AppError(503, "SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD.");
  }
}

export async function initiateAppointmentPayment(
  patient: { id: string; name?: string; email?: string },
  appointmentId: string,
) {
  ensureSslcommerzConfigured();
  if (!Types.ObjectId.isValid(appointmentId)) throw new AppError(400, "Invalid appointment id");

  const appointment = await AppointmentModel.findById(appointmentId);
  if (!appointment) throw new AppError(404, "Appointment not found.");
  if (appointment.patientId !== patient.id) {
    throw new AppError(403, "You do not own this appointment.");
  }
  if (appointment.status === "CANCELLED") {
    throw new AppError(409, "Cancelled appointments cannot be paid for.");
  }
  if (appointment.paymentStatus === "PAID" || appointment.status === "CONFIRMED" || appointment.status === "IN_PROGRESS" || appointment.status === "COMPLETED") {
    const existingPaid = await PaymentModel.findOne({ appointmentId: appointment._id, status: "PAID" }).sort({ paidAt: -1, createdAt: -1 }).lean();
    return {
      alreadyPaid: true,
      appointmentId: String(appointment._id),
      payment: existingPaid,
      gatewayUrl: null,
    };
  }

  const amount = Number(appointment.consultationFee);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(400, "Appointment consultation fee is invalid.");
  }

  // Reuse an existing initiated/validation-pending payment for the same appointment to avoid orphan records.
  let payment = await PaymentModel.findOne({
    appointmentId: appointment._id,
    patientId: patient.id,
    status: { $in: ["INITIATED", "VALIDATION_PENDING"] },
  }).sort({ createdAt: -1 });

  if (!payment) {
    // unique transaction ID with collision retry
    let transactionId = makeTransactionId();
    for (let i = 0; i < 3; i += 1) {
      const exists = await PaymentModel.exists({ transactionId });
      if (!exists) break;
      transactionId = makeTransactionId();
    }
    payment = await PaymentModel.create({
      transactionId,
      appointmentId: appointment._id,
      patientId: patient.id,
      doctorId: appointment.doctorId,
      amount,
      currency: "BDT",
      status: "INITIATED",
      gateway: "SSLCOMMERZ",
    });
  } else {
    // Keep payment aligned with appointment source of truth.
    payment.amount = amount;
    payment.currency = "BDT";
    payment.doctorId = appointment.doctorId;
  }

  const serverBase = getServerBaseUrl();
  const initResponse = await initiateSslcommerzSession({
    total_amount: amount,
    currency: "BDT",
    tran_id: payment.transactionId,
    success_url: `${serverBase}/api/v1/payments/sslcommerz/success`,
    fail_url: `${serverBase}/api/v1/payments/sslcommerz/fail`,
    cancel_url: `${serverBase}/api/v1/payments/sslcommerz/cancel`,
    ipn_url: `${serverBase}/api/v1/payments/sslcommerz/ipn`,
    shipping_method: "NO",
    product_name: `CareSync Consultation ${appointment.appointmentRef}`,
    product_category: "Healthcare",
    product_profile: "non-physical-goods",
    cus_name: appointment.patientName || patient.name || "CareSync Patient",
    cus_email: appointment.patientEmail || patient.email || "patient@caresync.local",
    cus_add1: "Bangladesh",
    cus_city: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: "01700000000",
    value_a: String(appointment._id),
    value_b: patient.id,
  });

  const gatewayUrl = asString(initResponse.GatewayPageURL) ?? asString(initResponse.redirectGatewayURL);
  const sessionKey = asString(initResponse.sessionkey);
  if (!gatewayUrl) {
    payment.status = "FAILED";
    payment.failedAt = new Date();
    payment.gatewayResponse = initResponse as unknown as Record<string, unknown>;
    await payment.save();
    throw new AppError(502, "SSLCommerz did not return a checkout URL.", {
      reason: initResponse.failedreason ?? initResponse.status,
    });
  }

  payment.status = "INITIATED";
  payment.gatewaySessionKey = sessionKey;
  payment.gatewayResponse = initResponse as unknown as Record<string, unknown>;
  payment.failedAt = undefined;
  payment.cancelledAt = undefined;
  await payment.save();

  return {
    alreadyPaid: false,
    appointmentId: String(appointment._id),
    payment: payment.toObject(),
    gatewayUrl,
  };
}

async function findPaymentForCallback(payload: AnyRecord) {
  const tranId = asString(pickPayload(payload, "tran_id"));
  const valueA = asString(pickPayload(payload, "value_a")); // appointmentId
  const valueB = asString(pickPayload(payload, "value_b")); // patientId

  if (tranId) {
    const byTran = await PaymentModel.findOne({ transactionId: tranId });
    if (byTran) return byTran;
  }

  if (valueA && Types.ObjectId.isValid(valueA)) {
    const query: Record<string, unknown> = { appointmentId: new Types.ObjectId(valueA) };
    if (valueB) query.patientId = valueB;
    const byAppointment = await PaymentModel.findOne(query).sort({ createdAt: -1 });
    if (byAppointment) return byAppointment;
  }

  return null;
}

function amountsMatch(expected: number, actual: number): boolean {
  return Math.abs(expected - actual) <= 0.01;
}

function extractValidationFields(validation: SslcommerzValidationResponse) {
  return {
    status: asString(validation.status),
    tranId: asString(validation.tran_id),
    valId: asString(validation.val_id),
    amount: asNumber(validation.amount ?? validation.store_amount),
    currency: normalizeCurrency(validation.currency ?? validation.currency_type),
  };
}

async function markFailedOrCancelled(paymentId: Types.ObjectId, kind: "FAILED" | "CANCELLED", payload: AnyRecord) {
  const now = new Date();
  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new AppError(404, "Payment record not found.");

  // Never downgrade a verified paid payment.
  if (payment.status === "PAID") {
    return { payment: payment.toObject(), ignored: true as const, reason: "already_paid" as const };
  }

  const appointment = await AppointmentModel.findById(payment.appointmentId);
  if (!appointment) {
    // Still update payment for auditability.
    if (payment.status !== kind) {
      payment.status = kind;
      payment.gatewayResponse = { ...(payment.gatewayResponse ?? {}), callback: payload };
      if (kind === "FAILED") payment.failedAt = now;
      if (kind === "CANCELLED") payment.cancelledAt = now;
      await payment.save();
    }
    return { payment: payment.toObject(), ignored: false as const, appointment: null };
  }

  // Only mutate appointment if it is still pending/unpaid (or same non-paid state). Avoid breaking completed flows.
  const canUpdateAppointment =
    appointment.paymentStatus !== "PAID" &&
    (appointment.status === "PENDING_PAYMENT" || appointment.status === "CANCELLED");

  const sessionSupported = await hasTransactionSupport();
  if (sessionSupported) {
    const session = await mongoose.startSession();
    try {
      let resultPayment = payment.toObject();
      await session.withTransaction(async () => {
        const p = await PaymentModel.findById(paymentId).session(session);
        const a = await AppointmentModel.findById(payment.appointmentId).session(session);
        if (!p) throw new AppError(404, "Payment record not found.");
        if (p.status === "PAID") {
          resultPayment = p.toObject();
          return;
        }
        p.status = kind;
        p.gatewayResponse = { ...(p.gatewayResponse ?? {}), callback: payload };
        if (kind === "FAILED") p.failedAt = now;
        if (kind === "CANCELLED") p.cancelledAt = now;
        p.idempotencyProcessedAt = now;
        await p.save({ session });

        if (a && a.paymentStatus !== "PAID" && (a.status === "PENDING_PAYMENT" || a.status === "CANCELLED")) {
          a.paymentStatus = kind === "FAILED" ? "FAILED" : "CANCELLED";
          // Keep appointment pending for possible retry unless it was explicitly cancelled elsewhere.
          if (a.status === "PENDING_PAYMENT") {
            // no status change
          }
          await a.save({ session });
        }
        resultPayment = p.toObject();
      });
      return { payment: resultPayment, ignored: false as const, appointment: appointment.toObject() };
    } finally {
      await session.endSession();
    }
  }

  // Fallback (non-transactional)
  if ((payment.status as string) !== "PAID") {
    payment.status = kind;
    payment.gatewayResponse = { ...(payment.gatewayResponse ?? {}), callback: payload };
    if (kind === "FAILED") payment.failedAt = now;
    if (kind === "CANCELLED") payment.cancelledAt = now;
    payment.idempotencyProcessedAt = now;
    await payment.save();
  }

  if (canUpdateAppointment) {
    appointment.paymentStatus = kind === "FAILED" ? "FAILED" : "CANCELLED";
    await appointment.save();
  }

  return { payment: payment.toObject(), ignored: false as const, appointment: appointment.toObject() };
}

async function markPaidFromValidation(paymentId: Types.ObjectId, validation: SslcommerzValidationResponse, payload: AnyRecord) {
  const fields = extractValidationFields(validation);
  const now = new Date();

  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new AppError(404, "Payment record not found.");

  if (payment.status === "PAID") {
    return { payment: payment.toObject(), idempotent: true as const };
  }

  const appointment = await AppointmentModel.findById(payment.appointmentId);
  if (!appointment) throw new AppError(404, "Appointment for payment not found.");

  // Ownership/reference checks against our own record
  if (appointment.patientId !== payment.patientId) {
    throw new AppError(409, "Payment record does not match appointment owner.");
  }
  if (String(appointment.doctorId) !== String(payment.doctorId)) {
    throw new AppError(409, "Payment record does not match appointment doctor.");
  }

  // Validate transaction identity
  if (fields.tranId && fields.tranId !== payment.transactionId) {
    throw new AppError(409, "Transaction ID mismatch.");
  }
  if (fields.valId && payment.valId && payment.valId !== fields.valId) {
    throw new AppError(409, "Validation ID mismatch for an already processed transaction.");
  }

  // Amount/currency verification
  if (typeof fields.amount !== "number" || !amountsMatch(payment.amount, fields.amount)) {
    throw new AppError(409, "Paid amount does not match the appointment amount.");
  }
  const currency = fields.currency ?? "BDT";
  if (currency !== payment.currency) {
    throw new AppError(409, "Paid currency does not match the payment currency.");
  }

  if (!isSslcommerzValidStatus(fields.status)) {
    throw new AppError(409, "SSLCommerz validation did not return a valid paid status.");
  }

  const sessionSupported = await hasTransactionSupport();
  if (sessionSupported) {
    const session = await mongoose.startSession();
    try {
      let resultPayment = payment.toObject();
      let idempotent = false;
      await session.withTransaction(async () => {
        const p = await PaymentModel.findById(paymentId).session(session);
        const a = await AppointmentModel.findById(payment.appointmentId).session(session);
        if (!p || !a) throw new AppError(404, "Payment or appointment not found.");
        if (p.status === "PAID") {
          idempotent = true;
          resultPayment = p.toObject();
          return;
        }
        if (a.status === "CANCELLED") {
          throw new AppError(409, "Appointment was cancelled before payment confirmation.");
        }
        // Re-check critical fields under transaction
        if (a.patientId !== p.patientId) throw new AppError(409, "Payment owner mismatch.");
        if (!amountsMatch(Number(a.consultationFee), p.amount) || !amountsMatch(Number(a.consultationFee), fields.amount!)) {
          throw new AppError(409, "Appointment amount mismatch.");
        }

        p.status = "PAID";
        p.valId = fields.valId ?? p.valId;
        p.paidAt = p.paidAt ?? now;
        p.failedAt = undefined;
        p.cancelledAt = undefined;
        p.gatewayResponse = { ...(p.gatewayResponse ?? {}), callback: payload, validation };
        p.idempotencyProcessedAt = now;
        await p.save({ session });

        a.paymentStatus = "PAID";
        if (a.status === "PENDING_PAYMENT") {
          a.status = "CONFIRMED";
          a.confirmedAt = a.confirmedAt ?? now;
        }
        await a.save({ session });

        resultPayment = p.toObject();
      });
      return { payment: resultPayment, idempotent };
    } finally {
      await session.endSession();
    }
  }

  // Fallback: atomic-ish guarded updates
  if (appointment.status === "CANCELLED") {
    throw new AppError(409, "Appointment was cancelled before payment confirmation.");
  }
  if (!amountsMatch(Number(appointment.consultationFee), payment.amount)) {
    throw new AppError(409, "Appointment amount mismatch.");
  }

  const paidPayment = await PaymentModel.findOneAndUpdate(
    { _id: payment._id, status: { $ne: "PAID" } },
    {
      $set: {
        status: "PAID",
        valId: fields.valId ?? payment.valId,
        paidAt: payment.paidAt ?? now,
        idempotencyProcessedAt: now,
        gatewayResponse: { ...(payment.gatewayResponse ?? {}), callback: payload, validation },
      },
      $unset: { failedAt: 1, cancelledAt: 1 },
    },
    { new: true },
  );

  if (!paidPayment) {
    const fresh = await PaymentModel.findById(payment._id).lean();
    return { payment: fresh ?? payment.toObject(), idempotent: true as const };
  }

  // Update appointment only if still pending/unpaid; do not overwrite in-progress/completed states.
  await AppointmentModel.findOneAndUpdate(
    { _id: appointment._id, status: "PENDING_PAYMENT" },
    { $set: { paymentStatus: "PAID", status: "CONFIRMED", confirmedAt: appointment.confirmedAt ?? now } },
  );
  // If already moved past pending (rare), still mark paid.
  await AppointmentModel.findOneAndUpdate(
    { _id: appointment._id, paymentStatus: { $ne: "PAID" }, status: { $ne: "PENDING_PAYMENT" } },
    { $set: { paymentStatus: "PAID" } },
  );

  return { payment: paidPayment.toObject(), idempotent: false as const };
}

async function verifyAndApplyGatewayResult(payload: AnyRecord, expectedKind: "success" | "fail" | "cancel" | "ipn") {
  const tranId = asString(pickPayload(payload, "tran_id"));
  const valId = asString(pickPayload(payload, "val_id"));

  const payment = await findPaymentForCallback(payload);
  if (!payment) {
    throw new AppError(404, "Payment record not found for this transaction.");
  }

  // For fail/cancel, SSLCommerz may not provide val_id. We still only update our own known record
  // and never trust client-side state. We mark as failed/cancelled after basic identity match.
  if (expectedKind === "fail" || expectedKind === "cancel") {
    const mapped = expectedKind === "fail" ? "FAILED" : "CANCELLED";
    const result = await markFailedOrCancelled(payment._id, mapped, payload);
    return { ok: true as const, kind: expectedKind, payment: result.payment, appointmentId: String(payment.appointmentId) };
  }

  // success/ipn: must validate server-to-server using val_id.
  if (!valId) {
    // Some integrations may send tran_id only; treat as pending validation failure.
    await PaymentModel.findByIdAndUpdate(payment._id, {
      $set: { status: "VALIDATION_PENDING", gatewayResponse: { ...(payment.gatewayResponse ?? {}), callback: payload } },
    });
    throw new AppError(400, "Missing val_id for payment validation.");
  }

  // Mark validation pending (idempotent) before remote call
  await PaymentModel.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["INITIATED", "VALIDATION_PENDING", "FAILED", "CANCELLED"] } },
    { $set: { status: "VALIDATION_PENDING", valId, gatewayResponse: { ...(payment.gatewayResponse ?? {}), callback: payload } } },
  );

  const validation = await validateSslcommerzTransaction({ valId });
  const vTranId = asString(validation.tran_id);
  if (tranId && vTranId && tranId !== vTranId) {
    throw new AppError(409, "Callback tran_id does not match validated tran_id.");
  }
  if (vTranId && vTranId !== payment.transactionId) {
    throw new AppError(409, "Validated transaction does not match the local payment record.");
  }

  // If validation says failed/cancelled, apply that (after validation API response).
  const validationStatus = asString(validation.status)?.toUpperCase();
  if (validationStatus && FAILED_STATUSES.has(validationStatus)) {
    const kind = validationStatus === "CANCELLED" ? "CANCELLED" : "FAILED";
    const result = await markFailedOrCancelled(payment._id, kind, { ...payload, validation });
    return { ok: true as const, kind, payment: result.payment, appointmentId: String(payment.appointmentId) };
  }

  const result = await markPaidFromValidation(payment._id, validation, payload);
  return { ok: true as const, kind: "success" as const, payment: result.payment, appointmentId: String(payment.appointmentId), idempotent: result.idempotent };
}

export async function handleSslcommerzSuccess(reqBody: unknown, reqQuery: unknown) {
  const payload = getCallbackPayload(reqBody, reqQuery);
  const result = await verifyAndApplyGatewayResult(payload, "success");
  const p = result.payment as unknown as AnyRecord;
  return {
    redirectUrl: resolveClientResultUrl("success", {
      transactionId: asString(pickPayload(payload, "tran_id")) ?? (p.transactionId as string | undefined),
      appointmentId: result.appointmentId,
      paymentId: String(p._id ?? ""),
    }),
    result,
  };
}

export async function handleSslcommerzFail(reqBody: unknown, reqQuery: unknown) {
  const payload = getCallbackPayload(reqBody, reqQuery);
  const result = await verifyAndApplyGatewayResult(payload, "fail");
  const p = result.payment as unknown as AnyRecord;
  return {
    redirectUrl: resolveClientResultUrl("fail", {
      transactionId: asString(pickPayload(payload, "tran_id")) ?? (p.transactionId as string | undefined),
      appointmentId: result.appointmentId,
      paymentId: String(p._id ?? ""),
      reason: asString(pickPayload(payload, "error")) ?? "Payment failed",
    }),
    result,
  };
}

export async function handleSslcommerzCancel(reqBody: unknown, reqQuery: unknown) {
  const payload = getCallbackPayload(reqBody, reqQuery);
  const result = await verifyAndApplyGatewayResult(payload, "cancel");
  const p = result.payment as unknown as AnyRecord;
  return {
    redirectUrl: resolveClientResultUrl("cancel", {
      transactionId: asString(pickPayload(payload, "tran_id")) ?? (p.transactionId as string | undefined),
      appointmentId: result.appointmentId,
      paymentId: String(p._id ?? ""),
      reason: "Payment cancelled",
    }),
    result,
  };
}

export async function handleSslcommerzIpn(reqBody: unknown, reqQuery: unknown) {
  const payload = getCallbackPayload(reqBody, reqQuery);
  const valId = asString(pickPayload(payload, "val_id"));
  const tranId = asString(pickPayload(payload, "tran_id"));

  // IPN may arrive for fail/cancel too; only validate when val_id exists.
  if (!valId) {
    // If we know the tran_id, record a safe failure/cancel marker only when status clearly indicates.
    const status = asString(pickPayload(payload, "status"))?.toUpperCase();
    if (tranId && status && FAILED_STATUSES.has(status)) {
      const payment = await PaymentModel.findOne({ transactionId: tranId });
      if (payment) {
        await markFailedOrCancelled(payment._id, status === "CANCELLED" ? "CANCELLED" : "FAILED", payload);
      }
    }
    return { ok: true, ignored: true, reason: "missing_val_id" };
  }

  const result = await verifyAndApplyGatewayResult(payload, "ipn");
  return { ok: true, result };
}

export async function getPaymentStatusForPatient(patientId: string, paymentId: string) {
  if (!Types.ObjectId.isValid(paymentId)) throw new AppError(400, "Invalid payment id");
  const payment = await PaymentModel.findById(paymentId).lean();
  if (!payment || payment.patientId !== patientId) throw new AppError(404, "Payment not found.");
  const appointment = await AppointmentModel.findById(payment.appointmentId).lean();
  return { payment, appointment };
}
