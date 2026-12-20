import { Types } from "mongoose";
import { ClinicModel, DepartmentModel, DoctorProfileModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import type { CreateDoctorProfileInput, UpdateDoctorProfileInput } from "./doctor.schema.js";

export async function getMyDoctorProfile(userId: string) {
  return DoctorProfileModel.findOne({ userId }).populate("departmentId").populate("clinicId").lean();
}

async function assertDepartmentExists(departmentId: string): Promise<void> {
  const exists = await DepartmentModel.exists({ _id: new Types.ObjectId(departmentId), isActive: true });
  if (!exists) {
    throw new AppError(400, "Selected department does not exist or is inactive");
  }
}

async function assertClinicExists(clinicId: string): Promise<void> {
  const exists = await ClinicModel.exists({ _id: new Types.ObjectId(clinicId), isActive: true });
  if (!exists) {
    throw new AppError(400, "Selected clinic does not exist or is inactive");
  }
}

function normalizePayload<T extends CreateDoctorProfileInput | UpdateDoctorProfileInput>(payload: T) {
  const data: Record<string, unknown> = { ...payload };
  if (typeof data.clinicId === "string") data.clinicId = new Types.ObjectId(data.clinicId);
  if (typeof data.departmentId === "string") data.departmentId = new Types.ObjectId(data.departmentId);
  if (Array.isArray(data.specialties)) data.specialties = [...new Set((data.specialties as string[]).map((s) => s.trim()).filter(Boolean))];
  if (Array.isArray(data.qualifications)) data.qualifications = [...new Set((data.qualifications as string[]).map((s) => s.trim()).filter(Boolean))];
  return data;
}

export async function createMyDoctorProfile(userId: string, email: string, payload: CreateDoctorProfileInput) {
  const existing = await DoctorProfileModel.findOne({ userId }).lean();
  if (existing) {
    throw new AppError(409, "Doctor profile already exists. Use update instead.");
  }

  await assertDepartmentExists(payload.departmentId);
  if (payload.clinicId) await assertClinicExists(payload.clinicId);

  const doc = await DoctorProfileModel.create({
    userId,
    email,
    ...normalizePayload(payload),
    verificationStatus: "PENDING",
    isVerifiedBadge: false,
    isActive: true,
    ratingAverage: 0,
    ratingCount: 0,
  });

  return doc.toObject();
}

export async function updateMyDoctorProfile(userId: string, payload: UpdateDoctorProfileInput) {
  const profile = await DoctorProfileModel.findOne({ userId });
  if (!profile) {
    throw new AppError(404, "Doctor profile not found. Create a profile first.");
  }

  if (payload.departmentId) await assertDepartmentExists(payload.departmentId);
  if (payload.clinicId) await assertClinicExists(payload.clinicId);

  const updates = normalizePayload(payload);

  // Re-submit for review when operator edits profile; admin must re-verify.
  updates.verificationStatus = "PENDING";
  updates.isVerifiedBadge = false;
  updates.verificationNote = undefined;

  Object.assign(profile, updates);
  await profile.save();
  return profile.toObject();
}

export async function listDoctorApplications(status?: "PENDING" | "APPROVED" | "REJECTED") {
  const filter: Record<string, unknown> = {};
  if (status) filter.verificationStatus = status;
  return DoctorProfileModel.find(filter)
    .populate("departmentId")
    .populate("clinicId")
    .sort({ updatedAt: -1 })
    .lean();
}

export async function getDoctorProfileById(doctorId: string) {
  if (!Types.ObjectId.isValid(doctorId)) throw new AppError(400, "Invalid doctor id");
  const doc = await DoctorProfileModel.findById(doctorId).populate("departmentId").populate("clinicId").lean();
  if (!doc) throw new AppError(404, "Doctor profile not found");
  return doc;
}

export async function verifyDoctorProfile(
  doctorId: string,
  input: { action: "APPROVE" | "REJECT"; verificationNote?: string; isVerifiedBadge?: boolean },
) {
  if (!Types.ObjectId.isValid(doctorId)) throw new AppError(400, "Invalid doctor id");

  const profile = await DoctorProfileModel.findById(doctorId);
  if (!profile) throw new AppError(404, "Doctor profile not found");

  if (input.action === "APPROVE") {
    profile.verificationStatus = "APPROVED";
    profile.isVerifiedBadge = input.isVerifiedBadge ?? true;
    profile.verificationNote = input.verificationNote;
  } else {
    profile.verificationStatus = "REJECTED";
    profile.isVerifiedBadge = false;
    profile.verificationNote = input.verificationNote ?? "Application rejected";
  }

  await profile.save();
  return profile.toObject();
}

export async function setDoctorActiveStatus(doctorId: string, isActive: boolean, reason?: string) {
  if (!Types.ObjectId.isValid(doctorId)) throw new AppError(400, "Invalid doctor id");
  const profile = await DoctorProfileModel.findById(doctorId);
  if (!profile) throw new AppError(404, "Doctor profile not found");
  profile.isActive = isActive;
  if (isActive && profile.verificationStatus === "SUSPENDED") {
    profile.verificationStatus = "APPROVED";
    profile.isVerifiedBadge = true;
  }
  if (!isActive) {
    profile.verificationStatus = "SUSPENDED";
    profile.isVerifiedBadge = false;
  }
  if (reason) profile.verificationNote = reason;
  await profile.save();
  return profile.toObject();
}
