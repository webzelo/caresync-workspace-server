import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid doctor ID");

export const wishlistDoctorParamSchema = z.object({
  doctorId: objectId,
});

export const wishlistListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type WishlistListQuery = z.infer<typeof wishlistListQuerySchema>;
