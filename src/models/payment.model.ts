import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import {
  PAYMENT_GATEWAYS,
  PAYMENT_STATUSES,
  type PaymentGateway,
  type PaymentStatus,
} from "../constants/enums.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Payment {
  transactionId: string;
  valId?: string;
  appointmentId: Types.ObjectId;
  patientId: string;
  doctorId: Types.ObjectId;
  amount: number;
  currency: string;
  status: PaymentStatus;
  gateway: PaymentGateway;
  gatewaySessionKey?: string;
  gatewayResponse?: Record<string, unknown>;
  paidAt?: Date;
  failedAt?: Date;
  cancelledAt?: Date;
  idempotencyProcessedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const paymentSchema = new Schema<Payment>(
  {
    transactionId: { type: String, required: true, trim: true, maxlength: 120 },
    valId: { type: String, trim: true, maxlength: 120 },
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Appointment,
      required: true,
    },
    patientId: { type: String, required: true, trim: true },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.DoctorProfile,
      required: true,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, trim: true, uppercase: true, default: "BDT" },
    status: {
      type: String,
      enum: [...PAYMENT_STATUSES],
      required: true,
      default: "INITIATED",
    },
    gateway: {
      type: String,
      enum: [...PAYMENT_GATEWAYS],
      required: true,
      default: "SSLCOMMERZ",
    },
    gatewaySessionKey: { type: String, trim: true, maxlength: 200 },
    gatewayResponse: { type: Schema.Types.Mixed, default: {} },
    paidAt: { type: Date },
    failedAt: { type: Date },
    cancelledAt: { type: Date },
    idempotencyProcessedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.payments,
  },
);

paymentSchema.index(
  { transactionId: 1 },
  { unique: true, name: "uniq_payment_transaction" },
);
paymentSchema.index({ appointmentId: 1 }, { name: "idx_payment_appointment" });
paymentSchema.index(
  { patientId: 1, createdAt: -1 },
  { name: "idx_payment_patient_created" },
);
paymentSchema.index({ status: 1, createdAt: -1 }, { name: "idx_payment_status_created" });
paymentSchema.index({ valId: 1 }, { name: "idx_payment_val_id" });

export const PaymentModel: Model<Payment> = getOrCreateModel<Payment>(
  MONGO_MODEL_NAMES.Payment,
  paymentSchema,
);
