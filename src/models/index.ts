import { AppointmentModel } from "./appointment.model.js";
import { BookingLockModel } from "./booking-lock.model.js";
import { ClinicModel } from "./clinic.model.js";
import { ConsultationNoteModel } from "./consultation-note.model.js";
import { DepartmentModel } from "./department.model.js";
import { DoctorProfileModel } from "./doctor-profile.model.js";
import { PaymentModel } from "./payment.model.js";
import { PrescriptionModel } from "./prescription.model.js";
import { ReviewModel } from "./review.model.js";
import { SlotModel } from "./slot.model.js";
import { SupportTicketModel } from "./support-ticket.model.js";
import { WishlistModel } from "./wishlist.model.js";

export * from "./appointment.model.js";
export * from "./booking-lock.model.js";
export * from "./clinic.model.js";
export * from "./common.js";
export * from "./consultation-note.model.js";
export * from "./department.model.js";
export * from "./doctor-profile.model.js";
export * from "./payment.model.js";
export * from "./prescription.model.js";
export * from "./review.model.js";
export * from "./slot.model.js";
export * from "./support-ticket.model.js";
export * from "./wishlist.model.js";

export const APPLICATION_MODELS = [
  DepartmentModel,
  ClinicModel,
  DoctorProfileModel,
  SlotModel,
  AppointmentModel,
  BookingLockModel,
  PaymentModel,
  PrescriptionModel,
  ConsultationNoteModel,
  ReviewModel,
  SupportTicketModel,
  WishlistModel,
];

export async function createModelIndexes(): Promise<void> {
  await Promise.all(
    APPLICATION_MODELS.map(async (applicationModel) => {
      await applicationModel.createIndexes();
    }),
  );
}
