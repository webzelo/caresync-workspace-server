import { Schema, type Model } from "mongoose";
import { APPLICATION_COLLECTIONS, MONGO_MODEL_NAMES } from "../config/collections.js";
import {
  SUPPORT_TICKET_STATUSES,
  type SupportTicketStatus,
} from "../constants/enums.js";
import { isEmail } from "../utils/validation.js";
import { getOrCreateModel } from "./model.helper.js";

export interface SupportTicket {
  name: string;
  email: string;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  source?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const supportTicketSchema = new Schema<SupportTicket>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      validate: {
        validator: (value: string) => isEmail(value),
        message: "Invalid email address",
      },
    },
    subject: { type: String, required: true, trim: true, maxlength: 180 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    status: {
      type: String,
      enum: [...SUPPORT_TICKET_STATUSES],
      required: true,
      default: "OPEN",
    },
    source: { type: String, trim: true, maxlength: 80, default: "contact-page" },
  },
  {
    timestamps: true,
    collection: APPLICATION_COLLECTIONS.supportTickets,
  },
);

supportTicketSchema.index(
  { status: 1, createdAt: -1 },
  { name: "idx_support_ticket_status_created" },
);
supportTicketSchema.index(
  { email: 1, createdAt: -1 },
  { name: "idx_support_ticket_email_created" },
);

export const SupportTicketModel: Model<SupportTicket> = getOrCreateModel<SupportTicket>(
  MONGO_MODEL_NAMES.SupportTicket,
  supportTicketSchema,
);
