import { Schema, type HydratedDocument, type Model, type Types } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import {
  ACTIVE_SLOT_STATUSES,
  CONSULTATION_MODES,
  SLOT_STATUSES,
  type ConsultationMode,
  type SlotStatus,
} from "../constants/enums.js";
import { isDateOnly, isTimeString, toUtcDateTime } from "../utils/date-time.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Slot {
  doctorId: Types.ObjectId;
  doctorUserId: string;
  date: string;
  startTime: string;
  endTime: string;
  startAt: Date;
  endAt: Date;
  consultationFee: number;
  mode: ConsultationMode;
  status: SlotStatus;
  appointmentId?: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export type SlotDocument = HydratedDocument<Slot>;

export interface SlotConflictInput {
  doctorId: Types.ObjectId;
  startAt: Date;
  endAt: Date;
  excludeId?: Types.ObjectId;
}

const slotSchema = new Schema<Slot>(
  {
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.DoctorProfile,
      required: true,
    },
    doctorUserId: { type: String, required: true, trim: true },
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
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: [...CONSULTATION_MODES], required: true },
    status: {
      type: String,
      enum: [...SLOT_STATUSES],
      required: true,
      default: "AVAILABLE",
    },
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: MONGO_MODEL_NAMES.Appointment,
    },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.slots,
  },
);

slotSchema.pre("validate", function () {
  if (isDateOnly(this.date) && isTimeString(this.startTime)) {
    this.startAt = toUtcDateTime(this.date, this.startTime);
  }

  if (isDateOnly(this.date) && isTimeString(this.endTime)) {
    this.endAt = toUtcDateTime(this.date, this.endTime);
  }

  if (
    this.startAt instanceof Date &&
    this.endAt instanceof Date &&
    this.endAt.getTime() <= this.startAt.getTime()
  ) {
    this.invalidate("endAt", "endAt must be after startAt");
  }
});

export async function findConflictingSlots({
  doctorId,
  startAt,
  endAt,
  excludeId,
}: SlotConflictInput): Promise<SlotDocument[]> {
  return SlotModel.find({
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    doctorId,
    status: { $in: [...ACTIVE_SLOT_STATUSES] },
    startAt: { $lt: endAt },
    endAt: { $gt: startAt },
  }).exec();
}

slotSchema.pre("save", async function () {
  const shouldCheck =
    this.isNew ||
    this.isModified("doctorId") ||
    this.isModified("startAt") ||
    this.isModified("endAt") ||
    this.isModified("status");

  if (!shouldCheck) {
    return;
  }

  if (!ACTIVE_SLOT_STATUSES.some((status) => status === this.status)) {
    return;
  }

  if (!(this.startAt instanceof Date) || !(this.endAt instanceof Date)) {
    return;
  }

  const conflicts = await findConflictingSlots({
    doctorId: this.doctorId,
    startAt: this.startAt,
    endAt: this.endAt,
    excludeId: this._id,
  });

  if (conflicts.length > 0) {
    throw new Error("Slot conflicts with an existing active slot for this doctor");
  }
});

slotSchema.index(
  { doctorId: 1, startAt: 1, endAt: 1 },
  { name: "idx_slot_doctor_window" },
);
slotSchema.index(
  { doctorId: 1, startAt: 1 },
  {
    unique: true,
    name: "uniq_active_slot_start",
    partialFilterExpression: { status: { $in: [...ACTIVE_SLOT_STATUSES] } },
  },
);
slotSchema.index(
  { doctorId: 1, date: 1, status: 1 },
  { name: "idx_slot_doctor_date_status" },
);

export const SlotModel: Model<Slot> = getOrCreateModel<Slot>(
  MONGO_MODEL_NAMES.Slot,
  slotSchema,
);
