import type { Request, Response } from "express";
import { z } from "zod";
import { DepartmentModel } from "../../models/index.js";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";

const slugify = (value: string) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export const departmentBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  description: z.string().trim().max(500).optional(),
  icon: z.string().trim().max(80).optional(),
  isActive: z.boolean().optional(),
});

export const departmentUpdateSchema = departmentBodySchema.partial().refine((v) => Object.keys(v).length > 0, "At least one field is required");
export const departmentIdParamSchema = z.object({ id: z.string().regex(/^[a-fA-F0-9]{24}$/) });

export async function listDepartmentsAdmin(_req: Request, res: Response): Promise<void> {
  const items = await DepartmentModel.find().sort({ name: 1 }).lean();
  sendSuccess(res, items, "Departments retrieved");
}

export async function createDepartment(req: Request, res: Response): Promise<void> {
  const body = departmentBodySchema.parse(req.body);
  const slug = body.slug ?? slugify(body.name);
  const exists = await DepartmentModel.findOne({ $or: [{ slug }, { name: body.name }] }).lean();
  if (exists) throw new AppError(409, "Department name or slug already exists");
  const doc = await DepartmentModel.create({ ...body, slug, isActive: body.isActive ?? true });
  sendSuccess(res, doc.toObject(), "Department created", 201);
}

export async function updateDepartment(req: Request, res: Response): Promise<void> {
  const body = departmentUpdateSchema.parse(req.body);
  const dept = await DepartmentModel.findById(req.params.id);
  if (!dept) throw new AppError(404, "Department not found");
  if (body.name && !body.slug) body.slug = slugify(body.name);
  Object.assign(dept, body);
  await dept.save();
  sendSuccess(res, dept.toObject(), "Department updated");
}
