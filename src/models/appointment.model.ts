import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  APPOINTMENT_PAYMENT_STATUSES,
  APPOINTMENT_STATUSES,
  ATTENDANCE_STATUSES,
  CONSULTATION_MODES,
  type AppointmentPaymentStatus,
  type AppointmentStatus,
  type AttendanceStatus,
  type ConsultationMode,
} from "../constants/enums.js";
import { isDateOnly, isTimeString } from "../utils/date-time.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Appointment {
  appointmentRef: string;
  patientId: string;
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
  doctorId: Types.ObjectId;
  doctorUserId: string;
  slotId: Types.ObjectId;
  departmentId: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  mode: ConsultationMode;
  consultationFee: number;
  status: AppointmentStatus;
  paymentStatus: AppointmentPaymentStatus;
  symptoms?: string;
  medicalHistoryNote?: string;
  consultationNote?: string;
  attendanceStatus: AttendanceStatus;
  cancelReason?: string;
  cancelledBy?: string;
  confirmedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const appointmentSchema = new Schema<Appointment>(
  {
    appointmentRef: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    patientId: { type: String, required: true, trim: true },
    patientName: { type: String, required: true, trim: true, maxlength: 120 },
    patientEmail: { type: String, required: true, trim: true, lowercase: true },
    patientPhone: { type: String, trim: true, maxlength: 30 },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.DoctorProfile,
      required: true,
    },
    doctorUserId: { type: String, required: true, trim: true },
    slotId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Slot,
      required: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Department,
      required: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: (value: string) => isDateOnly(value),
        message: "date must be a valid YYYY-MM-DD value",
      },
    },
    startTime: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: (value: string) => isTimeString(value),
        message: "startTime must use HH:mm format",
      },
    },
    endTime: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: (value: string) => isTimeString(value),
        message: "endTime must use HH:mm format",
      },
    },
    mode: { type: String, enum: [...CONSULTATION_MODES], required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: [...APPOINTMENT_STATUSES],
      required: true,
      default: "PENDING_PAYMENT",
    },
    paymentStatus: {
      type: String,
      enum: [...APPOINTMENT_PAYMENT_STATUSES],
      required: true,
      default: "UNPAID",
    },
    symptoms: { type: String, trim: true, maxlength: 3000 },
    medicalHistoryNote: { type: String, trim: true, maxlength: 3000 },
    consultationNote: { type: String, trim: true, maxlength: 5000 },
    attendanceStatus: {
      type: String,
      enum: [...ATTENDANCE_STATUSES],
      required: true,
      default: "NOT_MARKED",
    },
    cancelReason: { type: String, trim: true, maxlength: 1000 },
    cancelledBy: { type: String, trim: true, maxlength: 120 },
    confirmedAt: { type: Date },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.appointments,
  },
);

appointmentSchema.index(
  { appointmentRef: 1 },
  { unique: true, name: "uniq_appointment_ref" },
);
appointmentSchema.index(
  { slotId: 1 },
  {
    unique: true,
    name: "uniq_active_appointment_slot",
    partialFilterExpression: {
      status: { $in: [...ACTIVE_APPOINTMENT_STATUSES] },
    },
  },
);
appointmentSchema.index(
  { doctorId: 1, date: 1, startTime: 1, endTime: 1, status: 1 },
  { name: "idx_appointment_collision" },
);
appointmentSchema.index(
  { patientId: 1, createdAt: -1 },
  { name: "idx_appointment_patient_created" },
);
appointmentSchema.index(
  { doctorUserId: 1, date: 1, status: 1 },
  { name: "idx_appointment_doctor_date_status" },
);
appointmentSchema.index(
  { status: 1, paymentStatus: 1 },
  { name: "idx_appointment_status_payment" },
);

export const AppointmentModel: Model<Appointment> = getOrCreateModel<Appointment>(
  MONGO_MODEL_NAMES.Appointment,
  appointmentSchema,
);
