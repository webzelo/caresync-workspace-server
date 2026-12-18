import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Review {
  appointmentId: Types.ObjectId;
  doctorId: Types.ObjectId;
  patientId: string;
  rating: number;
  comment?: string;
  isVisible: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const reviewSchema = new Schema<Review>(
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
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "Rating must be an integer from 1 to 5",
      },
    },
    comment: { type: String, trim: true, maxlength: 2000 },
    isVisible: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.reviews,
  },
);

reviewSchema.index(
  { appointmentId: 1 },
  { unique: true, name: "uniq_review_appointment" },
);
reviewSchema.index(
  { doctorId: 1, createdAt: -1 },
  { name: "idx_review_doctor_created" },
);

export const ReviewModel: Model<Review> = getOrCreateModel<Review>(
  MONGO_MODEL_NAMES.Review,
  reviewSchema,
);
