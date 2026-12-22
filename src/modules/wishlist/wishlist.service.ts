import { Types } from "mongoose";
import { APPLICATION_COLLECTIONS } from "../../config/collections.js";
import { DoctorProfileModel, WishlistModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import type { WishlistListQuery } from "./wishlist.schema.js";

export interface SavedDoctorSummary {
  id: string;
  name: string;
  specialization: string;
  consultationFee: number;
  currency: string;
  location?: string;
  imageUrl?: string | null;
  profileUrl: string;
  verified: boolean;
  savedAt: Date;
}

const PUBLIC_DOCTOR_FILTER = {
  verificationStatus: "APPROVED",
  isActive: true,
  isVerifiedBadge: true,
} as const;

async function assertPublicDoctor(doctorId: string): Promise<void> {
  const exists = await DoctorProfileModel.exists({
    _id: new Types.ObjectId(doctorId),
    ...PUBLIC_DOCTOR_FILTER,
  });
  if (!exists) {
    throw new AppError(404, "Specialist not found or not available for booking");
  }
}

export async function listSavedDoctors(patientId: string, query: WishlistListQuery) {
  const [total, items] = await Promise.all([
    WishlistModel.countDocuments({ patientId }).exec(),
    WishlistModel.aggregate([
      { $match: { patientId } },
      { $sort: { createdAt: -1 } },
      { $skip: (query.page - 1) * query.limit },
      { $limit: query.limit },
      {
        $lookup: {
          from: APPLICATION_COLLECTIONS.doctorProfiles,
          localField: "doctorId",
          foreignField: "_id",
          as: "doctor",
        },
      },
      { $unwind: "$doctor" },
      {
        $lookup: {
          from: APPLICATION_COLLECTIONS.departments,
          localField: "doctor.departmentId",
          foreignField: "_id",
          as: "department",
        },
      },
      { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          id: { $toString: "$doctor._id" },
          name: "$doctor.name",
          specialization: {
            $ifNull: [
              "$department.name",
              { $ifNull: [{ $arrayElemAt: ["$doctor.specialties", 0] }, "General Medicine"] },
            ],
          },
          consultationFee: "$doctor.consultationFee",
          currency: { $literal: "BDT" },
          location: "$doctor.location",
          imageUrl: "$doctor.profileImageUrl",
          profileUrl: { $concat: ["/doctors/", { $toString: "$doctor._id" }] },
          verified: "$doctor.isVerifiedBadge",
          savedAt: "$createdAt",
        },
      },
    ]),
  ]);

  return {
    items: items as SavedDoctorSummary[],
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function addSavedDoctor(patientId: string, doctorId: string) {
  await assertPublicDoctor(doctorId);
  const result = await WishlistModel.updateOne(
    { patientId, doctorId: new Types.ObjectId(doctorId) },
    { $setOnInsert: { patientId, doctorId: new Types.ObjectId(doctorId) } },
    { upsert: true },
  );
  return { saved: true, created: result.upsertedCount > 0 };
}

export async function removeSavedDoctor(patientId: string, doctorId: string) {
  if (!Types.ObjectId.isValid(doctorId)) {
    throw new AppError(400, "Invalid doctor ID");
  }
  const result = await WishlistModel.deleteOne({
    patientId,
    doctorId: new Types.ObjectId(doctorId),
  });
  if (result.deletedCount === 0) {
    throw new AppError(404, "Specialist is not in your saved list");
  }
  return { saved: false };
}
