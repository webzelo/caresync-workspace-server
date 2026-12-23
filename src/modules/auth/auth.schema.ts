import { z } from "zod";

const optionalImageUrl = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value),
    "Must be a valid HTTP(S) image URL",
  )
  .optional();

export const updateMeSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  bio: z.string().trim().max(1000).optional(),
  image: optionalImageUrl,
  profileImageUrl: optionalImageUrl,
});

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
