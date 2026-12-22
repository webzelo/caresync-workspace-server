import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid id");

export const bookAppointmentSchema = z.object({
  slotId: objectId,
  patientPhone: z
    .string()
    .trim()
    .min(7, "Phone number is required")
    .max(30, "Phone number is too long")
    .regex(/^[+0-9()\-\s]+$/, "Phone number contains invalid characters"),
  symptoms: z.string().trim().min(5, "Symptoms/reason is required").max(3000),
  medicalHistoryNote: z.string().trim().max(3000).optional(),
});

export const appointmentIdParamSchema = z.object({ appointmentId: objectId });

export const updateAppointmentStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  cancelReason: z.string().trim().max(1000).optional(),
});

export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
