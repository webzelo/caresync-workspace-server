import type { Model, QueryFilter } from "mongoose";
import type { PaginationMeta } from "./http-response.js";

export interface PaginationOptions {
  page: number;
  limit: number;
  sort?: "asc" | "desc";
  sortField?: string;
}

export function paginationSkip(options: PaginationOptions): number {
  return (options.page - 1) * options.limit;
}

export function paginationSort(options: PaginationOptions): Record<string, 1 | -1> {
  return { [options.sortField ?? "createdAt"]: options.sort === "asc" ? 1 : -1 };
}

export function buildPaginationMeta(
  options: PaginationOptions,
  total: number,
): PaginationMeta {
  return {
    page: options.page,
    limit: options.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / options.limit)),
  };
}

export async function paginateDocuments<T>(
  model: Model<T>,
  filter: QueryFilter<T>,
  options: PaginationOptions,
  populate: readonly string[] = [],
): Promise<{ items: T[]; meta: PaginationMeta }> {
  let query = model
    .find(filter)
    .sort(paginationSort(options))
    .skip(paginationSkip(options))
    .limit(options.limit);

  for (const path of populate) {
    query = query.populate(path);
  }

  const [items, total] = await Promise.all([
    query.lean(),
    model.countDocuments(filter),
  ]);

  return {
    items: items as unknown as T[],
    meta: buildPaginationMeta(options, total),
  };
}
