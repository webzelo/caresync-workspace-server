import type { Response } from "express";

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  error?: unknown;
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

export function sendError(
  res: Response,
  statusCode: number,
  message: string,
  error?: unknown,
): void {
  const body: ApiResponse<null> = {
    success: false,
    message,
    data: null,
    ...(error !== undefined ? { error } : {}),
  };
  res.status(statusCode).json(body);
}
