import type { Request, Response } from "express";
import { sendPaginated, sendSuccess } from "../../utils/http-response.js";
import type { CreateSupportTicketInput, ListSupportTicketsQuery } from "./support.schema.js";
import { createSupportTicket, listSupportTickets } from "./support.service.js";

export async function postSupportTicket(req: Request, res: Response): Promise<void> {
  const ticket = await createSupportTicket(req.body as CreateSupportTicketInput);
  sendSuccess(res, ticket, "Support ticket submitted", 201);
}

export async function getSupportTickets(req: Request, res: Response): Promise<void> {
  const query = (req as Request & { validatedQuery?: ListSupportTicketsQuery }).validatedQuery ?? {
    page: 1,
    limit: 20,
  };
  const result = await listSupportTickets(query);
  sendPaginated(res, result.data, result.meta, "Support tickets retrieved");
}
