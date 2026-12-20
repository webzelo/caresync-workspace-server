import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";
import { getMyPayment, listMyPayments } from "./payment.service.js";

function paramId(req: Request, name: string): string {
  const value = req.params[name];
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, `Missing ${name}`);
  return id;
}

export async function getMyPayments(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(res, await listMyPayments(auth.id), "Payments retrieved");
}

export async function getMyPaymentById(req: Request, res: Response): Promise<void> {
  const auth = req.authUser;
  if (!auth) throw new AppError(401, "Authentication required");
  sendSuccess(res, await getMyPayment(auth.id, paramId(req, "paymentId")), "Payment retrieved");
}
