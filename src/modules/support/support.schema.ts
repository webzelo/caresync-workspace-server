import { z } from "zod";

export const createSupportTicketSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(180),
  subject: z.string().trim().min(3).max(180),
  message: z.string().trim().min(10).max(4000),
  source: z.enum(["contact-page", "general"]).optional(),
});

export const listSupportTicketsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED"]).optional(),
});

export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;
export type ListSupportTicketsQuery = z.infer<typeof listSupportTicketsQuerySchema>;
