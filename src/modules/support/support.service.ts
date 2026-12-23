import { SupportTicketModel } from "../../models/index.js";
import type { PaginationMeta } from "../../utils/http-response.js";
import type { CreateSupportTicketInput, ListSupportTicketsQuery } from "./support.schema.js";

export interface SupportTicketResult {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  source: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

function toResult(doc: {
  _id: unknown;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  source?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}): SupportTicketResult {
  return {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    subject: doc.subject,
    message: doc.message,
    status: doc.status,
    source: doc.source ?? null,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export async function createSupportTicket(
  input: CreateSupportTicketInput,
): Promise<SupportTicketResult> {
  const ticket = await SupportTicketModel.create({
    name: input.name,
    email: input.email.toLowerCase(),
    subject: input.subject,
    message: input.message,
    source: input.source ?? "contact-page",
    status: "OPEN",
  });

  return toResult(ticket.toObject());
}

export async function listSupportTickets(
  query: ListSupportTicketsQuery,
): Promise<{ data: SupportTicketResult[]; meta: PaginationMeta }> {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;

  const [docs, total] = await Promise.all([
    SupportTicketModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .exec(),
    SupportTicketModel.countDocuments(filter).exec(),
  ]);

  return {
    data: docs.map((doc) => toResult(doc.toObject())),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
