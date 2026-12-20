import type { Request, Response } from "express";
import { z } from "zod";
import { Types } from "mongoose";
import { ClinicModel } from "../../models/index.js";
import { sendSuccess } from "../../utils/http-response.js";
import { AppError } from "../../utils/app-error.js";

const slugify = (value: string) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const addressSchema = z.object({
  line1: z.string().trim().min(1).max(160),
  line2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(1).max(80),
  area: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().min(1).max(80),
});

export const clinicBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  description: z.string().trim().max(800).optional(),
  address: addressSchema,
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().optional(),
  websiteUrl: z.string().trim().url().optional(),
  departmentIds: z.array(z.string().regex(/^[a-fA-F0-9]{24}$/)).default([]),
  isActive: z.boolean().optional(),
});

export const clinicUpdateSchema = clinicBodySchema.partial().refine((v) => Object.keys(v).length > 0, "At least one field is required");
export const clinicIdParamSchema = z.object({ id: z.string().regex(/^[a-fA-F0-9]{24}$/) });

export async function listClinicsAdmin(_req: Request, res: Response): Promise<void> {
  const items = await ClinicModel.find().sort({ name: 1 }).lean();
  sendSuccess(res, items, "Clinics retrieved");
}

export async function createClinic(req: Request, res: Response): Promise<void> {
  const body = clinicBodySchema.parse(req.body);
  const slug = body.slug ?? slugify(body.name);
  const exists = await ClinicModel.findOne({ $or: [{ slug }, { name: body.name }] }).lean();
  if (exists) throw new AppError(409, "Clinic name or slug already exists");
  const doc = await ClinicModel.create({
    ...body,
    slug,
    departmentIds: body.departmentIds.map((id) => new Types.ObjectId(id)),
    isActive: body.isActive ?? true,
  });
  sendSuccess(res, doc.toObject(), "Clinic created", 201);
}

export async function updateClinic(req: Request, res: Response): Promise<void> {
  const body = clinicUpdateSchema.parse(req.body);
  const clinic = await ClinicModel.findById(req.params.id);
  if (!clinic) throw new AppError(404, "Clinic not found");
  if (body.name && !body.slug) body.slug = slugify(body.name);
  const update: Record<string, unknown> = { ...body };
  if (body.departmentIds) update.departmentIds = body.departmentIds.map((id) => new Types.ObjectId(id));
  Object.assign(clinic, update);
  await clinic.save();
  sendSuccess(res, clinic.toObject(), "Clinic updated");
}
