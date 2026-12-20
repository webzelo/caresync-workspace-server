import { z } from "zod";
import { CONSULTATION_MODES } from "../../constants/enums.js";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid id");
const httpUrl = z.string().trim().url().refine((v) => v.startsWith("http://") || v.startsWith("https://"), "URL must start with http:// or https://");

const stringList = z.array(z.string().trim().min(1).max(120)).max(30);

export const createDoctorProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30).optional(),
  profileImageUrl: httpUrl.optional(),
  bio: z.string().trim().max(2000).optional(),
  departmentId: objectId,
  clinicId: objectId.optional().nullable(),
  specialties: stringList.default([]),
  qualifications: stringList.default([]),
  licenseNumber: z.string().trim().min(2).max(80),
  licenseDocumentUrl: httpUrl,
  clinicName: z.string().trim().max(120).optional(),
  clinicAddress: z.string().trim().max(300).optional(),
  location: z.string().trim().min(2).max(120),
  consultationFee: z.number().min(0),
  consultationModes: z.array(z.enum([...CONSULTATION_MODES])).min(1),
  experienceYears: z.number().int().min(0).max(80).optional(),
});

export const updateDoctorProfileSchema = createDoctorProfileSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "At least one field is required",
);

export const adminVerifyDoctorSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  verificationNote: z.string().trim().max(1000).optional(),
  isVerifiedBadge: z.boolean().optional(),
});

export const adminSuspendDoctorSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(1000).optional(),
});

export const doctorIdParamSchema = z.object({
  doctorId: objectId,
});

export type CreateDoctorProfileInput = z.infer<typeof createDoctorProfileSchema>;
export type UpdateDoctorProfileInput = z.infer<typeof updateDoctorProfileSchema>;
