import type { Response } from "express";

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = "Request completed successfully",
  statusCode = 200,
): void {
  const body: ApiResponse<T> = {
    success: true,
    message,
    data,
  };

  res.status(statusCode).json(body);
}
