import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { isHttpUrl } from "../utils/validation.js";
import { getOrCreateModel } from "./model.helper.js";

export interface ConsultationNote {
  appointmentId: Types.ObjectId;
  doctorId: Types.ObjectId;
  patientId: string;
  note?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const consultationNoteSchema = new Schema<ConsultationNote>(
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
    note: { type: String, trim: true, maxlength: 5000 },
    attachmentUrl: {
      type: String,
      trim: true,
      validate: {
        validator: (value: string) => isHttpUrl(value),
        message: "Attachment URL must start with http:// or https://",
      },
    },
    attachmentName: { type: String, trim: true, maxlength: 200 },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.consultationNotes,
  },
);

consultationNoteSchema.index(
  { appointmentId: 1 },
  { name: "idx_consultation_note_appointment" },
);
consultationNoteSchema.index(
  { doctorId: 1, createdAt: -1 },
  { name: "idx_consultation_note_doctor_created" },
);
consultationNoteSchema.index(
  { patientId: 1, createdAt: -1 },
  { name: "idx_consultation_note_patient_created" },
);

export const ConsultationNoteModel: Model<ConsultationNote> = getOrCreateModel<ConsultationNote>(
  MONGO_MODEL_NAMES.ConsultationNote,
  consultationNoteSchema,
);
