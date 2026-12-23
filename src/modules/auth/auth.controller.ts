import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { getBetterAuthDb } from "../../config/better-auth-db.js";
import { sendSuccess } from "../../utils/http-response.js";
import type { ApiResponse } from "../../utils/http-response.js";
import type { UpdateMeInput } from "./auth.schema.js";

interface UserProfile {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: "ADMIN" | "OPERATOR" | "USER";
  isActive: boolean;
  profileCompleted: boolean;
  profileImageUrl: string | null;
  phone: string | null;
  bio: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

function toProfile(doc: Record<string, unknown>): UserProfile {
  const rawId = doc._id ?? doc.id;
  return {
    id: typeof rawId === "string" ? rawId : rawId instanceof ObjectId ? rawId.toHexString() : String(rawId ?? ""),
    name: typeof doc.name === "string" ? doc.name : "",
    email: typeof doc.email === "string" ? doc.email : "",
    emailVerified: Boolean(doc.emailVerified),
    image: typeof doc.image === "string" ? doc.image : null,
    role:
      doc.role === "ADMIN" || doc.role === "OPERATOR" || doc.role === "USER"
        ? doc.role
        : "USER",
    isActive: typeof doc.isActive === "boolean" ? doc.isActive : true,
    profileCompleted: typeof doc.profileCompleted === "boolean" ? doc.profileCompleted : false,
    profileImageUrl: typeof doc.profileImageUrl === "string" ? doc.profileImageUrl : null,
    phone: typeof doc.phone === "string" ? doc.phone : null,
    bio: typeof doc.bio === "string" ? doc.bio : null,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt : null,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt : null,
  };
}

function findByAuthId(id: string): Record<string, unknown> {
  const or: Record<string, unknown>[] = [{ id }, { _id: id }];
  if (ObjectId.isValid(id) && id.length === 24) {
    or.push({ _id: new ObjectId(id) });
  }
  return { ["$" + "or"]: or };
}

export async function getMe(request: Request, res: Response): Promise<void> {
  const authUser = request.authUser;
  if (!authUser) {
    const body: ApiResponse<null> = { success: false, message: "Authentication required", data: null };
    res.status(401).json(body);
    return;
  }

  const db = getBetterAuthDb();
  const user = await db.collection("user").findOne(findByAuthId(authUser.id));

  if (!user) {
    const body: ApiResponse<null> = { success: false, message: "User not found", data: null };
    res.status(404).json(body);
    return;
  }

  sendSuccess(res, toProfile(user as Record<string, unknown>), "Profile retrieved");
}

export async function updateMe(request: Request, res: Response): Promise<void> {
  const authUser = request.authUser;
  if (!authUser) {
    const body: ApiResponse<null> = { success: false, message: "Authentication required", data: null };
    res.status(401).json(body);
    return;
  }

  const payload = request.body as UpdateMeInput;
  const updates: Record<string, unknown> = {};

  if (payload.name !== undefined) updates.name = payload.name;
  if (payload.phone !== undefined) updates.phone = payload.phone || null;
  if (payload.bio !== undefined) updates.bio = payload.bio || null;
  if (payload.image !== undefined) updates.image = payload.image || null;
  if (payload.profileImageUrl !== undefined) updates.profileImageUrl = payload.profileImageUrl || null;

  if (Object.keys(updates).length === 0) {
    const response: ApiResponse<null> = {
      success: false,
      message: "No valid profile fields provided",
      data: null,
    };
    res.status(400).json(response);
    return;
  }

  updates.updatedAt = new Date();
  const db = getBetterAuthDb();
  const filter = findByAuthId(authUser.id);
  await db.collection("user").updateOne(filter, { ["$" + "set"]: updates });

  const user = await db.collection("user").findOne(filter);
  if (!user) {
    const response: ApiResponse<null> = { success: false, message: "User not found", data: null };
    res.status(404).json(response);
    return;
  }

  sendSuccess(res, toProfile(user as Record<string, unknown>), "Profile updated");
}
