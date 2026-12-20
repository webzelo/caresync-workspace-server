import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid id");

export const bookAppointmentSchema = z.object({
  slotId: objectId,
  symptoms: z.string().trim().max(3000).optional(),
  medicalHistoryNote: z.string().trim().max(3000).optional(),
});

export const appointmentIdParamSchema = z.object({ appointmentId: objectId });

export const updateAppointmentStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  cancelReason: z.string().trim().max(1000).optional(),
});

export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
