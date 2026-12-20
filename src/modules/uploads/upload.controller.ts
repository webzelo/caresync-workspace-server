import { z } from "zod";
import type { Request, Response } from "express";
import { sendSuccess, sendError } from "../../utils/http-response.js";
import { env } from "../../config/env.js";

const uploadBodySchema = z.object({
  imageBase64: z.string().min(20).max(15_000_000), // ~10MB base64-ish guard
  fileName: z.string().trim().max(200).optional(),
});

export async function uploadImageToImgbb(req: Request, res: Response): Promise<void> {
  const parsed = uploadBodySchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, "Invalid upload payload", parsed.error.flatten());
    return;
  }

  if (!env.IMGBB_API_KEY) {
    sendError(res, 503, "Image upload is not configured (missing IMGBB_API_KEY)");
    return;
  }

  const form = new URLSearchParams();
  form.set("key", env.IMGBB_API_KEY);
  form.set("image", parsed.data.imageBase64);
  if (parsed.data.fileName) form.set("name", parsed.data.fileName);

  const response = await fetch("https://api.imgbb.com/1/upload", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });

  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: { url?: string; display_url?: string; delete_url?: string } }
    | null;

  if (!response.ok || !json?.success || (!json.data?.display_url && !json.data?.url)) {
    sendError(res, 502, "Image upload failed");
    return;
  }

  sendSuccess(
    res,
    {
      url: json.data.display_url ?? json.data.url,
      deleteUrl: json.data.delete_url ?? null,
    },
    "Image uploaded successfully",
    201,
  );
}
