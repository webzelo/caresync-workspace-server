import { Schema, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Wishlist {
  patientId: string;
  doctorId: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

const wishlistSchema = new Schema<Wishlist>(
  {
    patientId: { type: String, required: true, trim: true },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.DoctorProfile,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.savedDoctors,
  },
);

wishlistSchema.index(
  { patientId: 1, doctorId: 1 },
  { unique: true, name: "uniq_wishlist_patient_doctor" },
);

export const WishlistModel: Model<Wishlist> = getOrCreateModel<Wishlist>(
  MONGO_MODEL_NAMES.Wishlist,
  wishlistSchema,
);
