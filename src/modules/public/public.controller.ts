
import type { Request, Response } from "express";
import {
  AppointmentModel,
  ClinicModel,
  DepartmentModel,
  DoctorProfileModel,
  ReviewModel,
} from "../../models/index.js";
import { APPLICATION_COLLECTIONS } from "../../config/collections.js";
import { sendSuccess } from "../../utils/http-response.js";

function sendServerError(res: Response): void {
  res.status(500).json({
    success: false,
    message: "Unable to retrieve public homepage data",
    data: null,
  });
}

export async function getFeaturedDoctors(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const doctors = await DoctorProfileModel.aggregate([
      {
        $match: {
          verificationStatus: "APPROVED",
          isActive: true,
          isVerifiedBadge: true,
        },
      },
      {
        $lookup: {
          from: APPLICATION_COLLECTIONS.departments,
          localField: "departmentId",
          foreignField: "_id",
          as: "department",
        },
      },
      { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } },
      {
        $sort: {
          ratingAverage: -1,
          ratingCount: -1,
          experienceYears: -1,
          createdAt: -1,
        },
      },
      { $limit: 6 },
      {
        $project: {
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
          consultationFee: 1,
          currency: { $literal: "BDT" },
          imageUrl: "$profileImageUrl",
          profileUrl: { $concat: ["/doctors/", { $toString: "$_id" }] },
          verified: "$isVerifiedBadge",
        },
      },
    ]);

    sendSuccess(res, doctors, "Featured doctors retrieved successfully");
  } catch (error) {
    console.error("Featured doctors error:", error);
    sendServerError(res);
  }
}

export async function getPublicDepartments(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const departments = await DepartmentModel.aggregate([
      { $match: { isActive: true } },
      {
        $lookup: {
          from: APPLICATION_COLLECTIONS.doctorProfiles,
          let: { departmentId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$departmentId", "$$departmentId"] },
                    { $eq: ["$verificationStatus", "APPROVED"] },
                    { $eq: ["$isActive", true] },
                    { $eq: ["$isVerifiedBadge", true] },
                  ],
                },
              },
            },
            { $count: "count" },
          ],
          as: "specialistStats",
        },
      },
      {
        $addFields: {
          specialistCount: {
            $ifNull: [
              { $arrayElemAt: ["$specialistStats.count", 0] },
              0,
            ],
          },
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          slug: 1,
          description: 1,
          icon: 1,
          specialistCount: 1,
        },
      },
      { $sort: { name: 1 } },
    ]);

    sendSuccess(res, departments, "Departments retrieved successfully");
  } catch (error) {
    console.error("Public departments error:", error);
    sendServerError(res);
  }
}

async function getEligibleReviewStats() {
  return ReviewModel.aggregate([
    { $match: { isVisible: true } },
    {
      $lookup: {
        from: APPLICATION_COLLECTIONS.appointments,
        let: {
          appointmentId: "$appointmentId",
          doctorId: "$doctorId",
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$_id", "$$appointmentId"] },
                  { $eq: ["$doctorId", "$$doctorId"] },
                  { $eq: ["$status", "COMPLETED"] },
                ],
              },
            },
          },
          { $project: { _id: 1 } },
        ],
        as: "appointment",
      },
    },
    { $unwind: "$appointment" },
    {
      $lookup: {
        from: APPLICATION_COLLECTIONS.doctorProfiles,
        let: { doctorId: "$doctorId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$_id", "$$doctorId"] },
                  { $eq: ["$verificationStatus", "APPROVED"] },
                  { $eq: ["$isActive", true] },
                  { $eq: ["$isVerifiedBadge", true] },
                ],
              },
            },
          },
          { $project: { _id: 1 } },
        ],
        as: "doctor",
      },
    },
    { $unwind: "$doctor" },
    {
      $group: {
        _id: null,
        averageRating: { $avg: "$rating" },
        totalReviews: { $sum: 1 },
      },
    },
  ]);
}

export async function getPublicStatistics(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const [
      verifiedSpecialists,
      activeClinics,
      completedConsultations,
      reviewStats,
    ] = await Promise.all([
      DoctorProfileModel.countDocuments({
        verificationStatus: "APPROVED",
        isActive: true,
        isVerifiedBadge: true,
      }),

      ClinicModel.countDocuments({
        isActive: true,
      }),

      AppointmentModel.countDocuments({
        status: "COMPLETED",
      }),

      getEligibleReviewStats(),
    ]);

    const rating = reviewStats[0];

    sendSuccess(
      res,
      {
        verifiedSpecialists,
        activeClinics,
        completedConsultations,
        averagePatientRating: rating
          ? Number(rating.averageRating.toFixed(1))
          : null,
        publishedReviews: rating?.totalReviews ?? 0,
      },
      "Homepage statistics retrieved successfully",
    );
  } catch (error) {
    console.error("Public statistics error:", error);
    sendServerError(res);
  }
}

export async function getPublicTestimonials(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const requestedLimit = Number(req.query.limit ?? 6);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(12, Math.max(1, Math.floor(requestedLimit)))
      : 6;

    const testimonials = await ReviewModel.aggregate([
      {
        $match: {
          isVisible: true,
          comment: { $exists: true, $ne: "" },
        },
      },
      {
        $lookup: {
          from: APPLICATION_COLLECTIONS.appointments,
          let: {
            appointmentId: "$appointmentId",
            doctorId: "$doctorId",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$_id", "$$appointmentId"] },
                    { $eq: ["$doctorId", "$$doctorId"] },
                    { $eq: ["$status", "COMPLETED"] },
                  ],
                },
              },
            },
            { $project: { _id: 1 } },
          ],
          as: "appointment",
        },
      },
      { $unwind: "$appointment" },
      {
        $lookup: {
          from: APPLICATION_COLLECTIONS.doctorProfiles,
          let: { doctorId: "$doctorId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$_id", "$$doctorId"] },
                    { $eq: ["$verificationStatus", "APPROVED"] },
                    { $eq: ["$isActive", true] },
                    { $eq: ["$isVerifiedBadge", true] },
                  ],
                },
              },
            },
            { $project: { name: 1 } },
          ],
          as: "doctor",
        },
      },
      { $unwind: "$doctor" },
      { $sort: { createdAt: -1 } },
      { $limit: limit },
      {
        $project: {
          _id: 1,
          rating: 1,
          comment: 1,
          createdAt: 1,
          doctorName: "$doctor.name",
          patientLabel: { $literal: "Verified patient" },
        },
      },
    ]);

    sendSuccess(
      res,
      testimonials,
      "Patient testimonials retrieved successfully",
    );
  } catch (error) {
    console.error("Public testimonials error:", error);
    sendServerError(res);
  }
}
