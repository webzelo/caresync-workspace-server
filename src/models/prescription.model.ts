import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { medicationSchema, type Medication } from "./common.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Prescription {
  appointmentId: Types.ObjectId;
  doctorId: Types.ObjectId;
  patientId: string;
  diagnosis?: string;
  medications: Medication[];
  advice?: string;
  followUpDate?: Date;
  issuedAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const prescriptionSchema = new Schema<Prescription>(
  {
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Appointment,
      required: true,
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.DoctorProfile,
      required: true,
    },
    patientId: { type: String, required: true, trim: true },
    diagnosis: { type: String, trim: true, maxlength: 2000 },
    medications: { type: [medicationSchema], default: [] },
    advice: { type: String, trim: true, maxlength: 3000 },
    followUpDate: { type: Date },
    issuedAt: { type: Date, required: true, default: () => new Date() },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.prescriptions,
  },
);

prescriptionSchema.index(
  { appointmentId: 1 },
  { name: "idx_prescription_appointment" },
);
prescriptionSchema.index(
  { doctorId: 1, issuedAt: -1 },
  { name: "idx_prescription_doctor_issued" },
);
prescriptionSchema.index(
  { patientId: 1, issuedAt: -1 },
  { name: "idx_prescription_patient_issued" },
);

export const PrescriptionModel: Model<Prescription> = getOrCreateModel<Prescription>(
  MONGO_MODEL_NAMES.Prescription,
  prescriptionSchema,
);
