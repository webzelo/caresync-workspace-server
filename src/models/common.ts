import { Schema } from "mongoose";
import { isNonNegativeInteger } from "../utils/validation.js";

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  area?: string;
  postalCode?: string;
  country: string;
}

export const addressSchema = new Schema<Address>(
  {
    line1: { type: String, required: true, trim: true, maxlength: 160 },
    line2: { type: String, trim: true, maxlength: 160 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    area: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, required: true, trim: true, maxlength: 80 },
  },
  { _id: false },
);

export interface Medication {
  name: string;
  dosage: string;
  duration: string;
  instruction?: string;
}

export const medicationSchema = new Schema<Medication>(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    dosage: { type: String, required: true, trim: true, maxlength: 120 },
    duration: { type: String, required: true, trim: true, maxlength: 120 },
    instruction: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

export const nonnegativeIntegerValidator = {
  validator: isNonNegativeInteger,
  message: "Value must be a non-negative integer",
};
