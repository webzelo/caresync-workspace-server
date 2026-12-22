import { Schema } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { getOrCreateModel } from "./model.helper.js";

export interface BookingLock {
  _id: string;
  token: string;
  lockedAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const bookingLockSchema = new Schema<BookingLock>(
  {
    _id: { type: String, required: true },
    token: { type: String, required: true },
    lockedAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.bookingLocks,
    versionKey: false,
  },
);

bookingLockSchema.index({ lockedAt: 1 }, { name: "idx_booking_lock_locked_at" });

export const BookingLockModel = getOrCreateModel<BookingLock>(
  MONGO_MODEL_NAMES.BookingLock,
  bookingLockSchema,
);
