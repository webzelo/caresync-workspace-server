import { Types } from "mongoose";
import { z } from "zod";
import { APPLICATION_COLLECTIONS } from "../../config/collections.js";
import { DepartmentModel, DoctorProfileModel } from "../../models/index.js";

export const doctorIdParamSchema = z.object({
  doctorId: z
    .string()
    .regex(/^[a-fA-F0-9]{24}$/, "Invalid doctor ID"),
});

export const doctorSearchQuerySchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    department: z.string().trim().max(120).optional(),
    city: z.string().trim().max(120).optional(),
    minFee: z.coerce.number().min(0).optional(),
    maxFee: z.coerce.number().min(0).optional(),
    sort: z
      .enum([
        "recommended",
        "fee-asc",
        "fee-desc",
        "rating-desc",
        "experience-desc",
        "name-asc",
      ])
      .default("recommended"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .refine(
    (value) =>
      value.maxFee === undefined ||
      value.minFee === undefined ||
      value.maxFee >= value.minFee,
    {
      message: "maxFee must be greater than or equal to minFee",
      path: ["maxFee"],
    },
  );

export type DoctorSearchQuery = z.infer<typeof doctorSearchQuerySchema>;
export type DoctorSort = DoctorSearchQuery["sort"];

export interface PublicDoctorCard {
  id: string;
  name: string;
  specialization: string;
  qualifications: string[];
  experienceYears: number;
  ratingAverage: number;
  ratingCount: number;
  consultationFee: number;
  currency: string;
  location?: string;
  imageUrl?: string | null;
  profileUrl?: string | null;
  verified: boolean;
}

export interface PublicDoctorDetail extends PublicDoctorCard {
  bio?: string;
  specialties: string[];
  consultationModes: string[];
  clinicName?: string;
  clinicAddress?: string;
}

export interface DoctorSearchResult {
  doctors: PublicDoctorCard[];
  total: number;
}

const PUBLIC_DOCTOR_FILTER = {
  verificationStatus: "APPROVED",
  isActive: true,
  isVerifiedBadge: true,
} as const;

const SORTS: Record<DoctorSort, Record<string, 1 | -1>> = {
  recommended: { ratingAverage: -1, ratingCount: -1, createdAt: -1 },
  "fee-asc": { consultationFee: 1, ratingAverage: -1, createdAt: -1 },
  "fee-desc": { consultationFee: -1, ratingAverage: -1, createdAt: -1 },
  "rating-desc": { ratingAverage: -1, ratingCount: -1, createdAt: -1 },
  "experience-desc": { experienceYears: -1, ratingAverage: -1, createdAt: -1 },
  "name-asc": { name: 1 },
};

const DOCTOR_CARD_PROJECTION = {
  _id: 0,
  id: { $toString: "$_id" },
  name: 1,
  specialization: {
    $ifNull: [
      "$department.name",
      { $ifNull: [{ $arrayElemAt: ["$specialties", 0] }, "General Medicine"] },
    ],
  },
  qualifications: { $ifNull: ["$qualifications", []] },
  experienceYears: { $ifNull: ["$experienceYears", 0] },
  ratingAverage: { $ifNull: ["$ratingAverage", 0] },
  ratingCount: { $ifNull: ["$ratingCount", 0] },
  consultationFee: 1,
  currency: { $literal: "BDT" },
  location: 1,
  imageUrl: "$profileImageUrl",
  profileUrl: { $concat: ["/doctors/", { $toString: "$_id" }] },
  verified: "$isVerifiedBadge",
} as const;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function departmentLookup() {
  return {
    $lookup: {
      from: APPLICATION_COLLECTIONS.departments,
      localField: "departmentId",
      foreignField: "_id",
      as: "department",
    },
  };
}

function unwindDepartment() {
  return { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } };
}

function clampLimit(limit: number): number {
  return Math.min(50, Math.max(1, Math.floor(limit)));
}

export async function findFeaturedDoctors(limit = 15): Promise<PublicDoctorCard[]> {
  const doctors = await DoctorProfileModel.aggregate([
    { $match: PUBLIC_DOCTOR_FILTER },
    departmentLookup(),
    unwindDepartment(),
    { $sort: SORTS.recommended },
    { $limit: clampLimit(limit) },
    { $project: DOCTOR_CARD_PROJECTION },
  ]);

  return doctors as PublicDoctorCard[];
}

export async function findPublicDoctorById(
  doctorId: string,
): Promise<PublicDoctorDetail | null> {
  if (!Types.ObjectId.isValid(doctorId)) {
    return null;
  }

  const [doctor] = await DoctorProfileModel.aggregate([
    {
      $match: {
        ...PUBLIC_DOCTOR_FILTER,
        _id: new Types.ObjectId(doctorId),
      },
    },
    departmentLookup(),
    unwindDepartment(),
    { $limit: 1 },
    {
      $project: {
        ...DOCTOR_CARD_PROJECTION,
        bio: 1,
        specialties: 1,
        consultationModes: 1,
        clinicName: 1,
        clinicAddress: 1,
      },
    },
  ]);

  return (doctor as PublicDoctorDetail | undefined) ?? null;
}

export async function searchDoctorProfiles(
  query: DoctorSearchQuery,
): Promise<DoctorSearchResult> {
  const { name, department, city, minFee, maxFee, sort, page, limit } = query;
  const filter: Record<string, unknown> = { ...PUBLIC_DOCTOR_FILTER };

  const q = name?.trim();
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    // Match doctor name, specialty/condition keywords, qualifications, bio, or location.
    filter.$or = [
      { name: rx },
      { specialties: rx },
      { qualifications: rx },
      { bio: rx },
      { location: rx },
      { clinicName: rx },
    ];
  }
  if (city) {
    filter.location = { $regex: escapeRegex(city), $options: "i" };
  }
  if (typeof minFee === "number" || typeof maxFee === "number") {
    filter.consultationFee = {
      ...(typeof minFee === "number" ? { $gte: minFee } : {}),
      ...(typeof maxFee === "number" ? { $lte: maxFee } : {}),
    };
  }

  if (department) {
    const escaped = escapeRegex(department);
    const matchedDepartment = await DepartmentModel.findOne({
      $or: [
        ...(department.match(/^[a-fA-F0-9]{24}$/) ? [{ _id: department }] : []),
        { slug: department.toLowerCase() },
        { name: { $regex: `^${escaped}$`, $options: "i" } },
      ],
    }).lean();

    if (!matchedDepartment?._id) {
      return { doctors: [], total: 0 };
    }

    filter.departmentId = matchedDepartment._id;
  }

  const [doctors, total] = await Promise.all([
    DoctorProfileModel.aggregate([
      { $match: filter },
      departmentLookup(),
      unwindDepartment(),
      { $sort: SORTS[sort] },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $project: DOCTOR_CARD_PROJECTION },
    ]),
    DoctorProfileModel.countDocuments(filter),
  ]);

  return { doctors: doctors as PublicDoctorCard[], total };
}


