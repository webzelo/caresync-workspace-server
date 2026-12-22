import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { AppointmentModel, BookingLockModel, DoctorProfileModel, SlotModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import type { BookAppointmentInput } from "./appointment.schema.js";

function makeRef() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `APT-${ymd}-${rand}`;
}

async function hasTransactionSupport(): Promise<boolean> {
  // MongoMemoryServer standalone doesn't support transactions; replica set does.
  try {
    const admin = mongoose.connection.db?.admin();
    if (!admin) return false;
    const info = await admin.command({ hello: 1 });
    return Boolean((info as { setName?: string }).setName);
  } catch {
    return false;
  }
}

const LOCK_STALE_MS = 30_000;
const LOCK_RETRY_MS = 10;
const LOCK_MAX_WAIT_MS = 2_000;

interface DoctorDayLock {
  id: string;
  token: string;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireDoctorDayLock(doctorId: Types.ObjectId, date: string): Promise<DoctorDayLock> {
  const id = `${doctorId.toString()}:${date}`;
  const token = randomUUID();

  try {
    await BookingLockModel.create({ _id: id, token, lockedAt: new Date() });
    return { id, token };
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }

  const deadline = Date.now() + LOCK_MAX_WAIT_MS;
  while (Date.now() < deadline) {
    const acquired = await BookingLockModel.findOneAndUpdate(
      { _id: id, lockedAt: { $lte: new Date(Date.now() - LOCK_STALE_MS) } },
      { $set: { token, lockedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (acquired) return { id, token };
    await delay(LOCK_RETRY_MS);
  }

  throw new AppError(409, "Another booking for this doctor and date is still processing. Try again.");
}

async function releaseDoctorDayLock(lock: DoctorDayLock): Promise<void> {
  await BookingLockModel.deleteOne({ _id: lock.id, token: lock.token });
}

export async function bookAppointment(patient: { id: string; name?: string; email?: string }, input: BookAppointmentInput) {
  if (!Types.ObjectId.isValid(input.slotId)) throw new AppError(400, "Invalid slot id");
  const slotObjectId = new Types.ObjectId(input.slotId);

  const initialSlot = await SlotModel.findById(slotObjectId).lean();
  if (!initialSlot) throw new AppError(404, "Slot not found.");
  if (initialSlot.status !== "AVAILABLE") throw new AppError(409, "This slot is no longer available.");
  if (initialSlot.startAt.getTime() <= Date.now()) throw new AppError(400, "This slot is in the past.");

  const doctor = await DoctorProfileModel.findById(initialSlot.doctorId).lean();
  if (!doctor || doctor.verificationStatus !== "APPROVED" || !doctor.isActive || !doctor.isVerifiedBadge) {
    throw new AppError(409, "Doctor is not available for booking.");
  }

  // Serialize all bookings for the same doctor/date so overlapping slots cannot be
  // reserved concurrently. The slot atomic update still protects same-slot races.
  const lock = await acquireDoctorDayLock(initialSlot.doctorId, initialSlot.date);
  try {
    const slot = await SlotModel.findById(slotObjectId).lean();
    if (!slot || slot.status !== "AVAILABLE") {
      throw new AppError(409, "This slot was just booked by someone else.");
    }

    const conflicting = await AppointmentModel.findOne({
      doctorId: slot.doctorId,
      status: { $in: ["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS"] },
      $or: [
        { slotId: slot._id },
        { date: slot.date, startTime: { $lt: slot.endTime }, endTime: { $gt: slot.startTime } },
      ],
    }).lean();
    if (conflicting) throw new AppError(409, "This time slot is already booked.");

    const createAppointmentDoc = () => ({
      appointmentRef: makeRef(),
      patientId: patient.id,
      patientName: patient.name?.trim() || "Patient",
      patientEmail: (patient.email ?? "").trim().toLowerCase() || `${patient.id}@local.invalid`,
      patientPhone: input.patientPhone.trim(),
      doctorId: slot.doctorId,
      doctorUserId: slot.doctorUserId,
      slotId: slot._id,
      departmentId: doctor.departmentId,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      mode: slot.mode,
      consultationFee: slot.consultationFee,
      status: "PENDING_PAYMENT" as const,
      paymentStatus: "UNPAID" as const,
      symptoms: input.symptoms.trim(),
      medicalHistoryNote: input.medicalHistoryNote?.trim() || undefined,
      attendanceStatus: "NOT_MARKED" as const,
    });

    const supportsTx = await hasTransactionSupport();
    if (supportsTx) {
      const session = await mongoose.startSession();
      try {
        let appointment: unknown = null;
        await session.withTransaction(async () => {
          const reserved = await SlotModel.findOneAndUpdate(
            { _id: slot._id, status: "AVAILABLE", doctorId: slot.doctorId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime },
            { $set: { status: "BOOKED" } },
            { returnDocument: "after", session },
          );
          if (!reserved) throw new AppError(409, "This slot was just booked by someone else.");

          const [created] = await AppointmentModel.create([createAppointmentDoc()], { session });
          if (!created) throw new AppError(500, "Appointment could not be created.");
          await SlotModel.updateOne({ _id: reserved._id }, { $set: { appointmentId: created._id } }, { session });
          appointment = created.toObject();
        });
        if (!appointment) throw new AppError(500, "Appointment could not be created.");
        return appointment;
      } finally {
        await session.endSession();
      }
    }

    // Fallback: atomic slot reservation + compensating rollback.
    const reserved = await SlotModel.findOneAndUpdate(
      { _id: slot._id, status: "AVAILABLE", doctorId: slot.doctorId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime },
      { $set: { status: "BOOKED" } },
      { returnDocument: "after" },
    );
    if (!reserved) throw new AppError(409, "This slot was just booked by someone else.");

    try {
      const created = await AppointmentModel.create(createAppointmentDoc());
      await SlotModel.updateOne({ _id: reserved._id }, { $set: { appointmentId: created._id } });
      return created.toObject();
    } catch (err: unknown) {
      await SlotModel.updateOne(
        { _id: reserved._id, status: "BOOKED", appointmentId: { $exists: false } },
        { $set: { status: "AVAILABLE" } },
      );
      const code = typeof err === "object" && err && "code" in err ? (err as { code?: number }).code : undefined;
      const msg = err instanceof Error ? err.message : "";
      if (code === 11000 || msg.includes("duplicate key")) {
        throw new AppError(409, "This slot was just booked by someone else.");
      }
      throw err;
    }
  } finally {
    // The lock has a stale-takeover fallback, so cleanup must not fail a completed booking.
    await releaseDoctorDayLock(lock).catch(() => undefined);
  }
}

export async function listMyAppointments(patientId: string, status?: string) {
  const filter: Record<string, unknown> = { patientId };
  if (status) {
    const allowed = new Set(["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);
    if (!allowed.has(status)) throw new AppError(400, "Invalid status filter");
    filter.status = status;
  }
  return AppointmentModel.find(filter).sort({ date: -1, startTime: -1, createdAt: -1 }).lean();
}

export async function getMyAppointment(patientId: string, appointmentId: string) {
  if (!Types.ObjectId.isValid(appointmentId)) throw new AppError(400, "Invalid appointment id");
  const appt = await AppointmentModel.findById(appointmentId).lean();
  if (!appt || appt.patientId !== patientId) throw new AppError(404, "Appointment not found.");
  return appt;
}

export async function listDoctorAppointments(doctorUserId: string) {
  const doctor = await DoctorProfileModel.findOne({ userId: doctorUserId }).lean();
  if (!doctor) throw new AppError(404, "Doctor profile not found.");
  return AppointmentModel.find({ doctorUserId, doctorId: doctor._id }).sort({ date: 1, startTime: 1 }).lean();
}

export async function updateAppointmentStatusForDoctor(doctorUserId: string, appointmentId: string, status: "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED", cancelReason?: string) {
  if (!Types.ObjectId.isValid(appointmentId)) throw new AppError(400, "Invalid appointment id");
  const appt = await AppointmentModel.findById(appointmentId);
  if (!appt || appt.doctorUserId !== doctorUserId) throw new AppError(404, "Appointment not found.");

  const allowed: Record<string, string[]> = {
    PENDING_PAYMENT: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["COMPLETED"],
    COMPLETED: [],
    CANCELLED: [],
  };
  const nexts = allowed[appt.status] ?? [];
  if (!nexts.includes(status)) {
    throw new AppError(409, `Cannot change appointment status from ${appt.status} to ${status}.`);
  }

  appt.status = status;
  if (status === "CONFIRMED") appt.confirmedAt = new Date();
  if (status === "COMPLETED") { appt.completedAt = new Date(); appt.attendanceStatus = "PRESENT"; }
  if (status === "CANCELLED") { appt.cancelledAt = new Date(); appt.cancelReason = cancelReason; appt.cancelledBy = doctorUserId; }

  // release slot on cancellation
  if (status === "CANCELLED") {
    await SlotModel.updateOne({ _id: appt.slotId, status: "BOOKED" }, { $set: { status: "AVAILABLE" }, $unset: { appointmentId: 1 } });
  }
  if (status === "COMPLETED") {
    await SlotModel.updateOne({ _id: appt.slotId }, { $set: { status: "BOOKED" } });
  }
  await appt.save();
  return appt.toObject();
}

export async function cancelMyAppointment(patientId: string, appointmentId: string, reason?: string) {
  if (!Types.ObjectId.isValid(appointmentId)) throw new AppError(400, "Invalid appointment id");
  const appt = await AppointmentModel.findById(appointmentId);
  if (!appt || appt.patientId !== patientId) throw new AppError(404, "Appointment not found.");
  if (appt.status !== "PENDING_PAYMENT") {
    throw new AppError(409, "Only pending appointments can be cancelled.");
  }
  appt.status = "CANCELLED";
  appt.cancelledAt = new Date();
  appt.cancelReason = reason;
  appt.cancelledBy = patientId;
  await appt.save();
  await SlotModel.updateOne({ _id: appt.slotId, status: "BOOKED" }, { $set: { status: "AVAILABLE" }, $unset: { appointmentId: 1 } });
  return appt.toObject();
}
