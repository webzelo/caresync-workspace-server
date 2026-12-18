import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { isEmail, isHttpUrl, isSlug } from "../utils/validation.js";
import { addressSchema, type Address } from "./common.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Clinic {
  name: string;
  slug: string;
  description?: string;
  address: Address;
  phone?: string;
  email?: string;
  websiteUrl?: string;
  departmentIds: Types.ObjectId[];
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const clinicSchema = new Schema<Clinic>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      validate: {
        validator: (value: string) => isSlug(value),
        message: "Slug must be lowercase kebab-case",
      },
    },
    description: { type: String, trim: true, maxlength: 800 },
    address: { type: addressSchema, required: true },
    phone: { type: String, trim: true, maxlength: 30 },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      validate: {
        validator: (value: string) => isEmail(value),
        message: "Invalid email address",
      },
    },
    websiteUrl: {
      type: String,
      trim: true,
      validate: {
        validator: (value: string) => isHttpUrl(value),
        message: "Website URL must start with http:// or https://",
      },
    },
    departmentIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MONGO_MODEL_NAMES.Department }],
      default: [],
    },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.clinics,
  },
);

clinicSchema.index({ slug: 1 }, { unique: true, name: "uniq_clinic_slug" });
clinicSchema.index({ name: 1 }, { unique: true, name: "uniq_clinic_name" });
clinicSchema.index(
  { "address.city": 1, isActive: 1 },
  { name: "idx_clinic_city_active" },
);

export const ClinicModel: Model<Clinic> = getOrCreateModel<Clinic>(
  MONGO_MODEL_NAMES.Clinic,
  clinicSchema,
);
