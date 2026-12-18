export const ROLES = ["ADMIN", "OPERATOR", "USER"] as const;

export const CONSULTATION_MODES = ["IN_PERSON", "ONLINE"] as const;

export const DOCTOR_VERIFICATION_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
] as const;

export const SLOT_STATUSES = ["AVAILABLE", "RESERVED", "BOOKED", "CANCELLED"] as const;
export const ACTIVE_SLOT_STATUSES = ["AVAILABLE", "RESERVED", "BOOKED"] as const;

export const APPOINTMENT_STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const;
export const ACTIVE_APPOINTMENT_STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
] as const;

export const APPOINTMENT_PAYMENT_STATUSES = [
  "UNPAID",
  "PAID",
  "FAILED",
  "CANCELLED",
  "REFUNDED",
] as const;

export const ATTENDANCE_STATUSES = ["NOT_MARKED", "PRESENT", "ABSENT"] as const;

export const PAYMENT_STATUSES = [
  "INITIATED",
  "VALIDATION_PENDING",
  "PAID",
  "FAILED",
  "CANCELLED",
] as const;

export const PAYMENT_GATEWAYS = ["SSLCOMMERZ"] as const;

export const SUPPORT_TICKET_STATUSES = ["OPEN", "IN_REVIEW", "RESOLVED"] as const;

export type Role = (typeof ROLES)[number];
export type ConsultationMode = (typeof CONSULTATION_MODES)[number];
export type DoctorVerificationStatus = (typeof DOCTOR_VERIFICATION_STATUSES)[number];
export type SlotStatus = (typeof SLOT_STATUSES)[number];
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type AppointmentPaymentStatus = (typeof APPOINTMENT_PAYMENT_STATUSES)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type PaymentGateway = (typeof PAYMENT_GATEWAYS)[number];
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];
