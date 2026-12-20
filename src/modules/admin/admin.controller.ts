import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import { sendPaginated, sendSuccess } from "../../utils/http-response.js";
import {
  getAdminOverview,
  listAdminAppointments,
  listAdminClinics,
  listAdminDepartments,
  listAdminDoctors,
  listAdminTransactions,
  listAdminUsers,
  setUserActive,
  setUserRole,
} from "./admin.service.js";
import type {
  AdminListQuery,
  AppointmentListQuery,
  DoctorListQuery,
  SetRoleInput,
  SetUserActiveInput,
  TransactionListQuery,
  UserListQuery,
} from "./admin.schema.js";

function validatedQuery<T>(req: Request): T {
  const stored = (req as Request & { validatedQuery?: T }).validatedQuery;
  return (stored ?? req.query) as T;
}

function actorId(req: Request): string {
  if (!req.authUser) throw new AppError(401, "Authentication required");
  return req.authUser.id;
}

function paramId(req: Request): string {
  const value = req.params.id;
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError(400, "Missing id");
  return id;
}

export async function overview(_req: Request, res: Response): Promise<void> {
  sendSuccess(res, await getAdminOverview(), "Admin overview retrieved");
}

export async function doctors(req: Request, res: Response): Promise<void> {
  const result = await listAdminDoctors(validatedQuery<DoctorListQuery>(req));
  sendPaginated(res, result.items, result.meta, "Doctor applications retrieved");
}

export async function users(req: Request, res: Response): Promise<void> {
  const result = await listAdminUsers(validatedQuery<UserListQuery>(req));
  sendPaginated(res, result.items, result.meta, "Users retrieved");
}

export async function updateUserRole(req: Request, res: Response): Promise<void> {
  const user = await setUserRole(
    actorId(req),
    paramId(req),
    (req.body as SetRoleInput).role,
  );
  sendSuccess(res, user, "User role updated");
}

export async function updateUserActive(req: Request, res: Response): Promise<void> {
  const payload = req.body as SetUserActiveInput;
  const user = await setUserActive(actorId(req), paramId(req), payload.isActive, payload.reason);
  sendSuccess(res, user, payload.isActive ? "User reactivated" : "User deactivated");
}

export async function appointments(req: Request, res: Response): Promise<void> {
  const result = await listAdminAppointments(validatedQuery<AppointmentListQuery>(req));
  sendPaginated(res, result.items, result.meta, "Appointments retrieved");
}

export async function transactions(req: Request, res: Response): Promise<void> {
  const result = await listAdminTransactions(validatedQuery<TransactionListQuery>(req));
  sendPaginated(res, result.items, result.meta, "Transactions retrieved");
}

export async function departments(req: Request, res: Response): Promise<void> {
  const result = await listAdminDepartments(validatedQuery<AdminListQuery>(req));
  sendPaginated(res, result.items, result.meta, "Departments retrieved");
}

export async function clinics(req: Request, res: Response): Promise<void> {
  const result = await listAdminClinics(validatedQuery<AdminListQuery>(req));
  sendPaginated(res, result.items, result.meta, "Clinics retrieved");
}
