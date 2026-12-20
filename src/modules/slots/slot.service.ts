import { Types } from "mongoose";
import { DoctorProfileModel, SlotModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import { toUtcDateTime } from "../../utils/date-time.js";
import type { CreateSlotInput, UpdateSlotInput } from "./slot.schema.js";

export async function getApprovedDoctorForOperator(userId: string) {
  const doctor = await DoctorProfileModel.findOne({ userId });
  if (!doctor) throw new AppError(404, "Doctor profile not found. Create and verify your profile first.");
  if (doctor.verificationStatus !== "APPROVED" || !doctor.isActive) {
    throw new AppError(403, "Doctor profile must be approved and active to manage slots.");
  }
  return doctor;
}

function buildSlotTimes(input: { date: string; startTime: string; endTime: string }) {
  const startAt = toUtcDateTime(input.date, input.startTime);
  const endAt = toUtcDateTime(input.date, input.endTime);
  if (endAt.getTime() <= startAt.getTime()) throw new AppError(400, "endTime must be after startTime");
  if (startAt.getTime() < Date.now() - 60_000) throw new AppError(400, "Slot start time must be in the future");
  return { startAt, endAt };
}

async function assertNoOverlap(params: { doctorId: Types.ObjectId; startAt: Date; endAt: Date; excludeId?: Types.ObjectId }) {
  const conflict = await SlotModel.findOne({
    ...(params.excludeId ? { _id: { $ne: params.excludeId } } : {}),
    doctorId: params.doctorId,
    status: { $in: ["AVAILABLE", "RESERVED", "BOOKED"] },
    startAt: { $lt: params.endAt },
    endAt: { $gt: params.startAt },
  }).lean();
  if (conflict) throw new AppError(409, "This slot overlaps an existing active slot.");
}

export async function createSlotForOperator(userId: string, input: CreateSlotInput) {
  const doctor = await getApprovedDoctorForOperator(userId);
  const { startAt, endAt } = buildSlotTimes(input);
  await assertNoOverlap({ doctorId: doctor._id, startAt, endAt });

  try {
    const slot = await SlotModel.create({
      doctorId: doctor._id,
      doctorUserId: doctor.userId,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      startAt,
      endAt,
      consultationFee: input.consultationFee,
      mode: input.mode,
      status: "AVAILABLE",
    });
    return slot.toObject();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Slot conflicts") || (typeof err === "object" && err && "code" in err && (err as { code?: number }).code === 11000)) {
      throw new AppError(409, "This slot conflicts with an existing active slot.");
    }
    throw err;
  }
}

export async function listMySlots(userId: string) {
  const doctor = await DoctorProfileModel.findOne({ userId }).lean();
  if (!doctor) throw new AppError(404, "Doctor profile not found.");
  return SlotModel.find({ doctorId: doctor._id }).sort({ startAt: 1 }).lean();
}

export async function updateMySlot(userId: string, slotId: string, input: UpdateSlotInput) {
  const doctor = await getApprovedDoctorForOperator(userId);
  if (!Types.ObjectId.isValid(slotId)) throw new AppError(400, "Invalid slot id");
  const slot = await SlotModel.findById(slotId);
  if (!slot) throw new AppError(404, "Slot not found.");
  if (String(slot.doctorId) !== String(doctor._id) || slot.doctorUserId !== userId) {
    throw new AppError(403, "You do not own this slot.");
  }
  if (slot.status !== "AVAILABLE") {
    throw new AppError(409, "Only AVAILABLE slots can be edited.");
  }

  const next = {
    date: input.date ?? slot.date,
    startTime: input.startTime ?? slot.startTime,
    endTime: input.endTime ?? slot.endTime,
    consultationFee: input.consultationFee ?? slot.consultationFee,
    mode: input.mode ?? slot.mode,
  };
  const { startAt, endAt } = buildSlotTimes(next);
  await assertNoOverlap({ doctorId: doctor._id, startAt, endAt, excludeId: slot._id });

  Object.assign(slot, next, { startAt, endAt });
  try {
    await slot.save();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Slot conflicts") || (typeof err === "object" && err && "code" in err && (err as { code?: number }).code === 11000)) {
      throw new AppError(409, "This slot conflicts with an existing active slot.");
    }
    throw err;
  }
  return slot.toObject();
}

export async function deleteMySlot(userId: string, slotId: string) {
  const doctor = await DoctorProfileModel.findOne({ userId }).lean();
  if (!doctor) throw new AppError(404, "Doctor profile not found.");
  if (!Types.ObjectId.isValid(slotId)) throw new AppError(400, "Invalid slot id");
  const slot = await SlotModel.findById(slotId);
  if (!slot) throw new AppError(404, "Slot not found.");
  if (String(slot.doctorId) !== String(doctor._id) || slot.doctorUserId !== userId) {
    throw new AppError(403, "You do not own this slot.");
  }
  if (slot.status !== "AVAILABLE") {
    throw new AppError(409, "Only AVAILABLE slots can be removed.");
  }
  const activeAppointment = await SlotModel.db.model("Appointment").findOne({ slotId: slot._id, status: { $in: ["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS"] } }).lean();
  if (activeAppointment) throw new AppError(409, "Slot has an active appointment and cannot be removed.");
  await slot.deleteOne();
  return { id: slotId };
}

export async function listPublicSlotsForDoctor(doctorId: string, date?: string) {
  if (!Types.ObjectId.isValid(doctorId)) throw new AppError(400, "Invalid doctor id");
  const doctor = await DoctorProfileModel.findById(doctorId).lean();
  if (!doctor || doctor.verificationStatus !== "APPROVED" || !doctor.isActive || !doctor.isVerifiedBadge) {
    throw new AppError(404, "Doctor not found.");
  }
  const filter: Record<string, unknown> = {
    doctorId: doctor._id,
    status: "AVAILABLE",
    startAt: { $gt: new Date() },
  };
  if (date) filter.date = date;
  return SlotModel.find(filter).sort({ startAt: 1 }).select("date startTime endTime consultationFee mode status").lean();
}
