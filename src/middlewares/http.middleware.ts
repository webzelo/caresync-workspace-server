import type { NextFunction, Request, Response } from "express";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "../config/auth.js";
import type { ApiResponse } from "../utils/http-response.js";

let authHandlerPromise: Promise<ReturnType<typeof toNodeHandler>> | null = null;

async function getAuthHandler() {
  if (!authHandlerPromise) {
    authHandlerPromise = getAuth().then((auth) => toNodeHandler(auth));
  }
  return authHandlerPromise;
}

export async function betterAuthHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const handler = await getAuthHandler();
    await handler(req, res);
  } catch (error) {
    next(error);
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  const body: ApiResponse<null> = {
    success: false,
    message: "Route not found",
    data: null,
  };

  res.status(404).json(body);
}
