import { z } from "zod";

const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(1200),
});

export const aiChatSchema = z.object({
  message: z.string().trim().min(5, "Please describe your symptoms or question in a bit more detail.").max(1200),
  // Optional recent context only; never persisted server-side.
  history: z.array(chatMessageSchema).max(8).optional().default([]),
});

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type AiChatMessage = z.infer<typeof chatMessageSchema>;
