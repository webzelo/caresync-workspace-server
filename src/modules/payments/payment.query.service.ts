import { Types } from "mongoose";
import { PaymentModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";

export async function listMyPayments(patientId: string) {
  return PaymentModel.find({ patientId }).sort({ createdAt: -1 }).lean();
}

export async function getMyPayment(patientId: string, paymentId: string) {
  if (!Types.ObjectId.isValid(paymentId)) throw new AppError(400, "Invalid payment id");
  const payment = await PaymentModel.findById(paymentId).lean();
  if (!payment || payment.patientId !== patientId) throw new AppError(404, "Payment not found.");
  return payment;
}
