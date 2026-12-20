import { env } from "../config/env.js";
import type { ApiResponse } from "../utils/http-response.js";

export { sendSuccess } from "../utils/http-response.js";

export function sendError(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  message: string,
  statusCode = 400,
): void {
  const body: ApiResponse<null> = {
    success: false,
    message: env.NODE_ENV === "production" && statusCode >= 500 ? "Internal server error" : message,
    data: null,
  };
  res.status(statusCode).json(body);
}
