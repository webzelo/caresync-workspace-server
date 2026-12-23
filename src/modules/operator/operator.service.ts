import { Types } from "mongoose";
import { AppointmentModel, DoctorProfileModel, PaymentModel, PrescriptionModel, ReviewModel, SlotModel } from "../../models/index.js";
import { APPLICATION_COLLECTIONS } from "../../config/collections.js";
import { AppError } from "../../utils/app-error.js";
import type { AppointmentStatus } from "../../constants/enums.js";
import type { AttendanceInput, ConsultationNoteInput, PrescriptionInput, StatusInput } from "./operator.schema.js";

const STATUS_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING_PAYMENT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

function assertConsultationReady(status: AppointmentStatus): void {
  if (status !== "IN_PROGRESS" && status !== "COMPLETED") {
    throw new AppError(409, "Consultation notes and prescriptions require an in-progress or completed appointment.");
  }
}

export async function getDoctorOrThrow(userId: string) {
  const doctor = await DoctorProfileModel.findOne({ userId }).lean();
  if (!doctor) throw new AppError(404, "Doctor profile not found.");
  return doctor;
}

export async function getOwnedAppointmentOrThrow(doctorUserId: string, appointmentId: string) {
  if (!Types.ObjectId.isValid(appointmentId)) throw new AppError(400, "Invalid appointment id");
  const doctor = await getDoctorOrThrow(doctorUserId);
  const appointment = await AppointmentModel.findOne({ _id: appointmentId, doctorId: doctor._id, doctorUserId }).lean();
  if (!appointment) throw new AppError(404, "Appointment not found.");
  return { doctor, appointment };
}

export async function getOperatorDashboard(doctorUserId: string) {
  const doctor = await getDoctorOrThrow(doctorUserId);
  const doctorId = doctor._id;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const [counts] = await AppointmentModel.aggregate([
    { $match: { doctorId } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $in: ["$status", ["PENDING_PAYMENT", "CONFIRMED"]] }, 1, 0] } },
        inProgress: { $sum: { $cond: [{ $eq: ["$status", "IN_PROGRESS"] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } },
        today: { $sum: { $cond: [{ $eq: ["$date", today] }, 1, 0] } },
      },
    },
    {
      $project: {
        _id: 0,
        total: 1,
        pending: 1,
        inProgress: 1,
        completed: 1,
        cancelled: 1,
        today: 1,
      },
    },
  ]);

  const [revenue] = await PaymentModel.aggregate([
    { $match: { doctorId, status: "PAID" } },
    { $group: { _id: null, totalRevenue: { $sum: "$amount" }, paidCount: { $sum: 1 } } },
  ]);

  const [rating] = await ReviewModel.aggregate([
    { $match: { doctorId, isVisible: true } },
    { $group: { _id: null, averageRating: { $avg: "$rating" }, totalReviews: { $sum: 1 } } },
  ]);

  const upcoming = await AppointmentModel.find({
    doctorId,
    status: { $in: ["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS"] },
  }).sort({ date: 1, startTime: 1 }).limit(10).lean();

  return {
    doctor: { id: String(doctor._id), name: doctor.name, verificationStatus: doctor.verificationStatus },
    counts: counts ?? { total: 0, pending: 0, inProgress: 0, completed: 0, cancelled: 0, today: 0 },
    revenue: { totalRevenue: revenue?.totalRevenue ?? 0, paidCount: revenue?.paidCount ?? 0, currency: "BDT" },
    feedback: { averageRating: rating?.averageRating ? Number(rating.averageRating.toFixed(2)) : null, totalReviews: rating?.totalReviews ?? 0 },
    upcoming,
  };
}

export async function listOperatorAppointments(doctorUserId: string, query: { status?: string; date?: string }) {
  const doctor = await getDoctorOrThrow(doctorUserId);
  const filter: Record<string, unknown> = { doctorId: doctor._id, doctorUserId };
  if (query.status) filter.status = query.status;
  if (query.date) filter.date = query.date;
  return AppointmentModel.find(filter).sort({ date: 1, startTime: 1, createdAt: -1 }).lean();
}

export async function getOperatorAppointmentDetail(doctorUserId: string, appointmentId: string) {
  const { appointment } = await getOwnedAppointmentOrThrow(doctorUserId, appointmentId);

  const [prescriptions, previousAppointments] = await Promise.all([
    PrescriptionModel.find({ appointmentId: appointment._id, doctorId: appointment.doctorId }).sort({ issuedAt: -1 }).lean(),
    AppointmentModel.find({
      doctorId: appointment.doctorId,
      doctorUserId,
      patientId: appointment.patientId,
      _id: { $ne: appointment._id },
    }).sort({ date: -1, startTime: -1 }).limit(10).select("appointmentRef date startTime status symptoms medicalHistoryNote consultationNote attendanceStatus").lean(),
  ]);

  return { appointment, prescriptions, previousAppointments };
}

export async function updateAppointmentStatus(doctorUserId: string, appointmentId: string, input: StatusInput) {
  const { appointment } = await getOwnedAppointmentOrThrow(doctorUserId, appointmentId);
  const allowed = STATUS_TRANSITIONS[appointment.status] ?? [];
  if (!allowed.includes(input.status)) {
    throw new AppError(409, `Cannot change appointment status from ${appointment.status} to ${input.status}.`);
  }

  const set: Record<string, unknown> = { status: input.status };
  if (input.status === "CONFIRMED") set.confirmedAt = new Date();
  if (input.status === "COMPLETED") set.completedAt = new Date();
  if (input.status === "CANCELLED") {
    set.cancelledAt = new Date();
    set.cancelledBy = doctorUserId;
    set.cancelReason = input.cancelReason;
  }

  const updated = await AppointmentModel.findOneAndUpdate(
    { _id: appointment._id, doctorId: appointment.doctorId, doctorUserId, status: appointment.status },
    { $set: set },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(409, "Appointment status changed by another request. Refresh and try again.");

  if (input.status === "CANCELLED") {
    await SlotModel.updateOne(
      { _id: appointment.slotId, status: "BOOKED" },
      { $set: { status: "AVAILABLE" }, $unset: { appointmentId: 1 } },
    );
  }

  return updated;
}

export async function markAttendance(doctorUserId: string, appointmentId: string, input: AttendanceInput) {
  const { appointment } = await getOwnedAppointmentOrThrow(doctorUserId, appointmentId);
  if (appointment.status === "CANCELLED" || appointment.status === "COMPLETED") {
    throw new AppError(409, "Attendance cannot be changed for a completed/cancelled appointment.");
  }
  const updated = await AppointmentModel.findOneAndUpdate(
    { _id: appointment._id, doctorId: appointment.doctorId, doctorUserId },
    { $set: { attendanceStatus: input.attendanceStatus } },
    { returnDocument: "after" },
  ).lean();
  return updated;
}

export async function saveConsultationNote(doctorUserId: string, appointmentId: string, input: ConsultationNoteInput) {
  const { appointment } = await getOwnedAppointmentOrThrow(doctorUserId, appointmentId);
  assertConsultationReady(appointment.status);
  const updated = await AppointmentModel.findOneAndUpdate(
    { _id: appointment._id, doctorId: appointment.doctorId, doctorUserId },
    { $set: { consultationNote: input.doctorNote } },
    { returnDocument: "after" },
  ).lean();
  return updated;
}

export async function upsertPrescription(doctorUserId: string, appointmentId: string, input: PrescriptionInput) {
  const { doctor, appointment } = await getOwnedAppointmentOrThrow(doctorUserId, appointmentId);
  assertConsultationReady(appointment.status);

  const set: Record<string, unknown> = {
    appointmentId: appointment._id,
    doctorId: doctor._id,
    patientId: appointment.patientId,
    diagnosis: input.diagnosis,
    medications: input.medications,
    advice: input.advice,
    issuedAt: new Date(),
  };
  if (input.followUpDate) set.followUpDate = new Date(input.followUpDate);

  const prescription = await PrescriptionModel.findOneAndUpdate(
    { appointmentId: appointment._id, doctorId: doctor._id },
    { $set: set },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  ).lean();

  return prescription;
}

export async function getAppointmentDocumentData(doctorUserId: string, appointmentId: string) {
  const { doctor, appointment } = await getOwnedAppointmentOrThrow(doctorUserId, appointmentId);
  const prescriptions = await PrescriptionModel.find({ appointmentId: appointment._id, doctorId: doctor._id }).sort({ issuedAt: -1 }).lean();
  return { doctor, appointment, prescriptions };
}

export async function getOperatorAnalytics(doctorUserId: string) {
  const doctor = await getDoctorOrThrow(doctorUserId);
  const doctorObjectId = doctor._id;

  // Total revenue (#1 technical challenge: $match + $group + $project).
  const [revenueSummary] = await PaymentModel.aggregate([
    { $match: { doctorId: doctorObjectId, status: "PAID" } },
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: "$amount" },
        paidCount: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        totalRevenue: { $round: ["$totalRevenue", 2] },
        paidCount: 1,
      },
    },
  ]);

  const revenueByMonth = await PaymentModel.aggregate([
    { $match: { doctorId: doctorObjectId, status: "PAID" } },
    {
      $group: {
        _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
        revenue: { $sum: "$amount" },
        payments: { $sum: 1 },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1 } },
    {
      $project: {
        _id: 0,
        year: "$_id.year",
        month: "$_id.month",
        revenue: { $round: ["$revenue", 2] },
        payments: 1,
      },
    },
  ]);

  // Monthly appointment volume (#1 technical challenge). Grouping on the
  // appointment date keeps historical months stable even when records are backfilled.
  const monthlyAppointmentVolume = await AppointmentModel.aggregate([
    { $match: { doctorId: doctorObjectId } },
    {
      $group: {
        _id: { $substr: ["$date", 0, 7] },
        appointments: { $sum: 1 },
        confirmed: { $sum: { $cond: [{ $eq: ["$status", "CONFIRMED"] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        month: "$_id",
        appointments: 1,
        confirmed: 1,
        completed: 1,
        cancelled: 1,
      },
    },
  ]);

  // Average patient ratings per doctor (#1 technical challenge).
  const ratingRows = await ReviewModel.aggregate([
    { $match: { doctorId: doctorObjectId, isVisible: true } },
    {
      $group: {
        _id: "$doctorId",
        averageRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: APPLICATION_COLLECTIONS.doctorProfiles,
        localField: "_id",
        foreignField: "_id",
        as: "doctor",
      },
    },
    { $unwind: { path: "$doctor", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        doctorId: { $toString: "$_id" },
        doctorName: { $ifNull: ["$doctor.name", "Unknown doctor"] },
        averageRating: { $round: ["$averageRating", 2] },
        reviewCount: 1,
      },
    },
  ]);

  const averagePatientRatings = ratingRows.length > 0
    ? ratingRows
    : [{
        doctorId: String(doctor._id),
        doctorName: doctor.name,
        averageRating: doctor.ratingAverage ?? null,
        reviewCount: doctor.ratingCount ?? 0,
      }];

  const appointmentStats = await AppointmentModel.aggregate([
    { $match: { doctorId: doctorObjectId } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
    { $project: { _id: 0, status: "$_id", count: 1 } },
  ]);

  const totals = await AppointmentModel.aggregate([
    { $match: { doctorId: doctorObjectId } },
    {
      $group: {
        _id: null,
        totalAppointments: { $sum: 1 },
        completedAppointments: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
        cancelledAppointments: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } },
      },
    },
    { $project: { _id: 0, totalAppointments: 1, completedAppointments: 1, cancelledAppointments: 1 } },
  ]);

  const baseTotals = totals[0] ?? { totalAppointments: 0, completedAppointments: 0, cancelledAppointments: 0 };
  const totalRevenue = revenueSummary?.totalRevenue ?? 0;

  return {
    doctor: { id: String(doctor._id), name: doctor.name },
    totalRevenue,
    currency: "BDT",
    paidCount: revenueSummary?.paidCount ?? 0,
    monthlyAppointmentVolume,
    averagePatientRatings,
    totals: {
      ...baseTotals,
      totalRevenue,
      paidCount: revenueSummary?.paidCount ?? 0,
      currency: "BDT",
    },
    appointmentStats,
    revenueByMonth,
  };
}

export async function getOperatorReviews(doctorUserId: string) {
  const doctor = await getDoctorOrThrow(doctorUserId);
  const reviews = await ReviewModel.find({ doctorId: doctor._id }).sort({ createdAt: -1 }).limit(50).lean();
  const [summary] = await ReviewModel.aggregate([
    { $match: { doctorId: doctor._id, isVisible: true } },
    { $group: { _id: null, averageRating: { $avg: "$rating" }, total: { $sum: 1 } } },
    { $project: { _id: 0, averageRating: { $ifNull: [{ $round: ["$averageRating", 2] }, null] }, total: 1 } },
  ]);
  return { summary: summary ?? { averageRating: null, total: 0 }, reviews };
}
