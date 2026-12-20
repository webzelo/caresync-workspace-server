import type { Response } from "express";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  meta?: PaginationMeta;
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

export function sendPaginated<T>(
  res: Response,
  data: T,
  meta: PaginationMeta,
  message = "Records retrieved",
): void {
  const body: ApiResponse<T> = {
    success: true,
    message,
    data,
    meta,
  };

  res.status(200).json(body);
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
