import { z } from "zod";

export const initiatePaymentSchema = z.object({
  appointmentId: z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid appointment id"),
});

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;
