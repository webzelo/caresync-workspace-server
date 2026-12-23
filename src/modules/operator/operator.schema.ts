import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid id");

export const operatorAppointmentIdParamSchema = z.object({ appointmentId: objectId });

export const attendanceSchema = z.object({
  attendanceStatus: z.enum(["NOT_MARKED", "PRESENT", "ABSENT"]),
});

export const prescriptionSchema = z.object({
  diagnosis: z.string().trim().max(2000).optional(),
  medications: z.array(z.object({
    name: z.string().trim().min(1).max(160),
    dosage: z.string().trim().min(1).max(120),
    duration: z.string().trim().min(1).max(120),
    instruction: z.string().trim().max(500).optional(),
  })).max(50).default([]),
  advice: z.string().trim().max(3000).optional(),
  followUpDate: z.union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
    z.string().datetime(),
  ]).optional(),
});

export const consultationNoteSchema = z.object({
  doctorNote: z.string().trim().max(5000),
});

export const operatorStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  cancelReason: z.string().trim().max(1000).optional(),
});

export type AttendanceInput = z.infer<typeof attendanceSchema>;
export type PrescriptionInput = z.infer<typeof prescriptionSchema>;
export type ConsultationNoteInput = z.infer<typeof consultationNoteSchema>;
export type StatusInput = z.infer<typeof operatorStatusSchema>;
