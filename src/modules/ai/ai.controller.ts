import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { generateAiHealthReply } from "./ai.service.js";
import type { AiChatInput } from "./ai.schema.js";

export async function postAiChat(req: Request, res: Response): Promise<void> {
  const result = await generateAiHealthReply(req.body as AiChatInput);
  sendSuccess(res, result, "AI response generated");
}
