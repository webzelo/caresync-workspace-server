import { Schema, type Model } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import { isSlug } from "../utils/validation.js";
import { getOrCreateModel } from "./model.helper.js";

export interface Department {
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const departmentSchema = new Schema<Department>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      validate: {
        validator: (value: string) => isSlug(value),
        message: "Slug must be lowercase kebab-case",
      },
    },
    description: { type: String, trim: true, maxlength: 500 },
    icon: { type: String, trim: true, maxlength: 80 },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.departments,
  },
);

departmentSchema.index({ slug: 1 }, { unique: true, name: "uniq_department_slug" });
departmentSchema.index({ name: 1 }, { unique: true, name: "uniq_department_name" });
departmentSchema.index({ isActive: 1, name: 1 }, { name: "idx_active_department_name" });

export const DepartmentModel: Model<Department> = getOrCreateModel<Department>(
  MONGO_MODEL_NAMES.Department,
  departmentSchema,
);
