import { z } from "zod";
import { CONSULTATION_MODES } from "../../constants/enums.js";
import { isDateOnly, isTimeString, toUtcDateTime } from "../../utils/date-time.js";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid id");

const baseSlotSchema = z.object({
  date: z.string().trim().refine(isDateOnly, "date must be YYYY-MM-DD"),
  startTime: z.string().trim().refine(isTimeString, "startTime must be HH:mm"),
  endTime: z.string().trim().refine(isTimeString, "endTime must be HH:mm"),
  consultationFee: z.number().min(0),
  mode: z.enum([...CONSULTATION_MODES]),
});

function withSlotRefinements<T extends z.ZodTypeAny>(schema: T) {
  return schema.superRefine((value, ctx) => {
    const v = value as { date?: string; startTime?: string; endTime?: string };
    // For partial updates, only validate when the relevant fields are present.
    if (v.date && v.startTime && v.endTime) {
      const startAt = toUtcDateTime(v.date, v.startTime);
      const endAt = toUtcDateTime(v.date, v.endTime);
      if (endAt.getTime() <= startAt.getTime()) {
        ctx.addIssue({ code: "custom", path: ["endTime"], message: "endTime must be after startTime" });
      }
      if (startAt.getTime() < Date.now() - 60_000) {
        ctx.addIssue({ code: "custom", path: ["date"], message: "Slot start time must be in the future" });
      }
    } else if (v.startTime && v.endTime && !v.date) {
      // can't compare without date; service will validate merged values
      if (v.startTime >= v.endTime) {
        ctx.addIssue({ code: "custom", path: ["endTime"], message: "endTime must be after startTime" });
      }
    }
  });
}

export const createSlotSchema = withSlotRefinements(baseSlotSchema);
export const updateSlotSchema = withSlotRefinements(
  baseSlotSchema.partial().refine((v) => Object.keys(v).length > 0, "At least one field is required"),
);

export const slotIdParamSchema = z.object({ slotId: objectId });
export const doctorIdParamSchema = z.object({ doctorId: objectId });

export const listPublicSlotsQuerySchema = z.object({
  date: z.string().trim().refine(isDateOnly, "Invalid date").optional(),
});

export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;
