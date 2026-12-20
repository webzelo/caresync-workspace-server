import type { Request, Response } from "express";
import { z } from "zod";
import { DepartmentModel, DoctorProfileModel } from "../../models/index.js";
import { APPLICATION_COLLECTIONS } from "../../config/collections.js";

const querySchema = z.object({
  name: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  minFee: z.coerce.number().min(0).optional(),
  maxFee: z.coerce.number().min(0).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export async function searchPublicDoctors(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid search filters", data: null, error: parsed.error.flatten() });
    return;
  }

  const { name, department, city, minFee, maxFee, page, limit } = parsed.data;
  const filter: Record<string, unknown> = {
    verificationStatus: "APPROVED",
    isActive: true,
    isVerifiedBadge: true,
  };

  if (name) filter.name = { $regex: name, $options: "i" };
  if (city) filter.location = { $regex: city, $options: "i" };
  if (typeof minFee === "number" || typeof maxFee === "number") {
    filter.consultationFee = {
      ...(typeof minFee === "number" ? { $gte: minFee } : {}),
      ...(typeof maxFee === "number" ? { $lte: maxFee } : {}),
    };
  }

  if (department) {
    const escaped = department.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const dept = await DepartmentModel.findOne({
      $or: [
        ...(department.match(/^[a-fA-F0-9]{24}$/) ? [{ _id: department }] : []),
        { slug: department.toLowerCase() },
        { name: { $regex: `^${escaped}$`, $options: "i" } },
      ],
    }).lean();
    if (dept?._id) {
      filter.departmentId = dept._id;
    } else {
      res.status(200).json({ success: true, message: "Doctors retrieved", data: [], meta: { page, limit, total: 0, totalPages: 0 } });
      return;
    }
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    DoctorProfileModel.aggregate([
      { $match: filter },
      { $lookup: { from: APPLICATION_COLLECTIONS.departments, localField: "departmentId", foreignField: "_id", as: "department" } },
      { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } },
      { $sort: { ratingAverage: -1, ratingCount: -1, createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          _id: 0,
          id: { $toString: "$_id" },
          name: 1,
          specialization: { $ifNull: ["$department.name", "General Medicine"] },
          qualifications: { $ifNull: ["$qualifications", []] },
          experienceYears: { $ifNull: ["$experienceYears", 0] },
          consultationFee: 1,
          currency: { $literal: "BDT" },
          location: 1,
          imageUrl: "$profileImageUrl",
          profileUrl: { $concat: ["/doctors/", { $toString: "$_id" }] },
          verified: "$isVerifiedBadge",
        },
      },
    ]),
    DoctorProfileModel.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    message: "Doctors retrieved",
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  });
}
