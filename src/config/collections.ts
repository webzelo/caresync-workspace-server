export const APPLICATION_COLLECTIONS = {
  departments: "departments",
  clinics: "clinics",
  doctorProfiles: "doctorProfiles",
  slots: "slots",
  appointments: "appointments",
  payments: "payments",
  prescriptions: "prescriptions",
  consultationNotes: "consultationNotes",
  reviews: "reviews",
  supportTickets: "supportTickets",
  savedDoctors: "savedDoctors",
  bookingLocks: "bookingLocks",
} as const;

export const BETTER_AUTH_COLLECTIONS = {
  user: "user",
  session: "session",
  account: "account",
  verification: "verification",
  jwks: "jwks",
} as const;

export const MONGO_MODEL_NAMES = {
  Department: "Department",
  Clinic: "Clinic",
  DoctorProfile: "DoctorProfile",
  Slot: "Slot",
  Appointment: "Appointment",
  Payment: "Payment",
  Prescription: "Prescription",
  ConsultationNote: "ConsultationNote",
  Review: "Review",
  SupportTicket: "SupportTicket",
  Wishlist: "Wishlist",
  BookingLock: "BookingLock",
} as const;

export type ApplicationCollectionName =
  (typeof APPLICATION_COLLECTIONS)[keyof typeof APPLICATION_COLLECTIONS];

export type BetterAuthCollectionName =
  (typeof BETTER_AUTH_COLLECTIONS)[keyof typeof BETTER_AUTH_COLLECTIONS];
