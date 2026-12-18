import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import {
  CONSULTATION_MODES,
  DOCTOR_VERIFICATION_STATUSES,
  type ConsultationMode,
  type DoctorVerificationStatus,
} from "../constants/enums.js";
import { isEmail, isHttpUrl } from "../utils/validation.js";
import { getOrCreateModel } from "./model.helper.js";

export interface DoctorProfile {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  profileImageUrl?: string;
  bio?: string;
  departmentId: Types.ObjectId;
  clinicId?: Types.ObjectId;
  specialties: string[];
  qualifications: string[];
  licenseNumber: string;
  licenseDocumentUrl: string;
  clinicName?: string;
  clinicAddress?: string;
  location: string;
  consultationFee: number;
  consultationModes: ConsultationMode[];
  experienceYears?: number;
  verificationStatus: DoctorVerificationStatus;
  isVerifiedBadge: boolean;
  verificationNote?: string;
  ratingAverage: number;
  ratingCount: number;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const doctorProfileSchema = new Schema<DoctorProfile>(
  {
    userId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      validate: {
        validator: (value: string) => isEmail(value),
        message: "Invalid email address",
      },
    },
    phone: { type: String, trim: true, maxlength: 30 },
    profileImageUrl: {
      type: String,
      trim: true,
      validate: {
        validator: (value: string) => isHttpUrl(value),
        message: "Profile image URL must start with http:// or https://",
      },
    },
    bio: { type: String, trim: true, maxlength: 2000 },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Department,
      required: true,
    },
    clinicId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Clinic,
    },
    specialties: { type: [String], default: [] },
    qualifications: { type: [String], default: [] },
    licenseNumber: { type: String, required: true, trim: true, maxlength: 80 },
    licenseDocumentUrl: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: (value: string) => isHttpUrl(value),
        message: "License document URL must start with http:// or https://",
      },
    },
    clinicName: { type: String, trim: true, maxlength: 120 },
    clinicAddress: { type: String, trim: true, maxlength: 300 },
    location: { type: String, required: true, trim: true, maxlength: 120 },
    consultationFee: { type: Number, required: true, min: 0 },
    consultationModes: {
      type: [{ type: String, enum: [...CONSULTATION_MODES] }],
      required: true,
      validate: {
        validator: (values: ConsultationMode[]) => values.length > 0,
        message: "At least one consultation mode is required",
      },
    },
    experienceYears: { type: Number, min: 0, max: 80 },
    verificationStatus: {
      type: String,
      enum: [...DOCTOR_VERIFICATION_STATUSES],
      required: true,
      default: "PENDING",
    },
    isVerifiedBadge: { type: Boolean, required: true, default: false },
    verificationNote: { type: String, trim: true, maxlength: 1000 },
    ratingAverage: { type: Number, required: true, default: 0, min: 0, max: 5 },
    ratingCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "ratingCount must be an integer",
      },
    },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.doctorProfiles,
  },
);

doctorProfileSchema.index({ userId: 1 }, { unique: true, name: "uniq_doctor_user" });
doctorProfileSchema.index(
  { verificationStatus: 1, isActive: 1 },
  { name: "idx_doctor_verification_active" },
);
doctorProfileSchema.index(
  { departmentId: 1, verificationStatus: 1 },
  { name: "idx_doctor_department_verification" },
);
doctorProfileSchema.index({ location: 1 }, { name: "idx_doctor_location" });
doctorProfileSchema.index({ consultationFee: 1 }, { name: "idx_doctor_fee" });
doctorProfileSchema.index({ email: 1 }, { name: "idx_doctor_email" });
doctorProfileSchema.index(
  { name: "text", specialties: "text", clinicName: "text" },
  {
    name: "txt_doctor_search",
    weights: { name: 5, specialties: 3, clinicName: 1 },
  },
);

export const DoctorProfileModel: Model<DoctorProfile> = getOrCreateModel<DoctorProfile>(
  MONGO_MODEL_NAMES.DoctorProfile,
  doctorProfileSchema,
);
