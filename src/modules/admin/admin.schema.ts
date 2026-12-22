import { z } from "zod";
import { APPOINTMENT_PAYMENT_STATUSES, APPOINTMENT_STATUSES, PAYMENT_STATUSES, ROLES } from "../../constants/enums.js";
import { createDoctorProfileSchema } from "../doctors/doctor.schema.js";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid id");

const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(["asc", "desc"]).default("desc"),
});

export const adminListQuerySchema = pageSchema;

export const doctorListQuerySchema = pageSchema.extend({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]).optional(),
  departmentId: objectId.optional(),
});

export const userListQuerySchema = pageSchema.extend({
  role: z.enum([...ROLES]).optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});

export const appointmentListQuerySchema = pageSchema.extend({
  status: z.enum([...APPOINTMENT_STATUSES]).optional(),
  paymentStatus: z.enum([...APPOINTMENT_PAYMENT_STATUSES]).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").optional(),
});

export const transactionListQuerySchema = pageSchema.extend({
  status: z.enum([...PAYMENT_STATUSES]).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").optional(),
});

export const adminIdParamSchema = z.object({ id: objectId });

export const setRoleSchema = z.object({
  role: z.enum([...ROLES]),
});

export const setUserActiveSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

// Admin creates a real OPERATOR account + approved doctor profile. Role/verification
// are server-derived; temporary password is generated server-side and returned once.
export const adminCreateSpecialistSchema = createDoctorProfileSchema
  .extend({
    email: z.email().trim().toLowerCase(),
    createInitialSlots: z.boolean().default(true),
  })
  .strict();

export type AdminListQuery = z.infer<typeof adminListQuerySchema>;
export type DoctorListQuery = z.infer<typeof doctorListQuerySchema>;
export type UserListQuery = z.infer<typeof userListQuerySchema>;
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>;
export type SetRoleInput = z.infer<typeof setRoleSchema>;
export type SetUserActiveInput = z.infer<typeof setUserActiveSchema>;
export type AdminCreateSpecialistInput = z.infer<typeof adminCreateSpecialistSchema>;
