import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod: MongoMemoryServer | undefined;
let connection: typeof import("../database/connection.js");
let seed: typeof import("../scripts/seed.js");
let models: typeof import("../models/index.js");
let wishlistService: typeof import("../modules/wishlist/wishlist.service.js");
let invoiceService: typeof import("../modules/invoices/invoice.service.js");

function extractPdfText(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const lines: string[] = [];
  for (const match of raw.matchAll(/\[([^\]]+)\]\s*TJ/g)) {
    let line = "";
    for (const hex of match[1]!.matchAll(/<([0-9A-Fa-f]+)>/g)) {
      line += Buffer.from(hex[1]!, "hex").toString("latin1");
    }
    if (line.trim()) lines.push(line);
  }
  return lines.join("\n");
}

describe("CareSync optional distinction features", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_optional_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_optional_auth_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";

    [connection, seed, models, wishlistService, invoiceService] = await Promise.all([
      import("../database/connection.js"),
      import("../scripts/seed.js"),
      import("../models/index.js"),
      import("../modules/wishlist/wishlist.service.js"),
      import("../modules/invoices/invoice.service.js"),
    ]);

    await seed.seedDatabase();
  });

  after(async () => {
    await Promise.allSettled([connection?.disconnectApplicationDatabase()]);
    await mongod?.stop();
  });

  test("wishlist adds, lists, deduplicates, and removes saved specialists", async () => {
    const doctor = await models.DoctorProfileModel.findOne().lean();
    assert.ok(doctor);
    const doctorId = String(doctor._id);
    const patientId = "optional-feature-patient";

    const first = await wishlistService.addSavedDoctor(patientId, doctorId);
    assert.equal(first.created, true);
    const second = await wishlistService.addSavedDoctor(patientId, doctorId);
    assert.equal(second.created, false);

    const listed = await wishlistService.listSavedDoctors(patientId, { page: 1, limit: 20 });
    assert.equal(listed.meta.total, 1);
    assert.equal(listed.items[0]?.id, doctorId);
    assert.equal(listed.items[0]?.name, doctor.name);
    assert.equal(listed.items[0]?.profileUrl, `/doctors/${doctorId}`);

    await assert.rejects(
      () => wishlistService.addSavedDoctor(patientId, "000000000000000000000000"),
      /not found or not available/,
    );

    await wishlistService.removeSavedDoctor(patientId, doctorId);
    await assert.rejects(
      () => wishlistService.removeSavedDoctor(patientId, doctorId),
      /not in your saved list/,
    );
    assert.equal((await wishlistService.listSavedDoctors(patientId, { page: 1, limit: 20 })).meta.total, 0);
  });

  test("invoice requires a verified paid payment and includes required PDF fields", async () => {
    const doctor = await models.DoctorProfileModel.findOne().lean();
    assert.ok(doctor);
    const patientId = "invoice-test-patient";
    const activeAppointments = await models.AppointmentModel.find({
      status: { $in: ["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS", "COMPLETED"] },
    })
      .select("slotId")
      .lean();
    const occupiedSlotIds = new Set(activeAppointments.map((a) => String(a.slotId)));
    const slots = await models.SlotModel.find({ doctorId: doctor._id }).lean();
    const slot = slots.find((s) => !occupiedSlotIds.has(String(s._id)));
    assert.ok(slot, "An unbooked slot is required for invoice test");

    const appointment = await models.AppointmentModel.create({
      appointmentRef: "CS-INVOICE-TEST-1",
      patientId,
      patientName: "Test Patient",
      patientEmail: "patient@example.com",
      patientPhone: "+8801700000000",
      doctorId: doctor._id,
      doctorUserId: doctor.userId,
      slotId: slot._id,
      departmentId: doctor.departmentId,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      mode: "ONLINE",
      consultationFee: doctor.consultationFee,
      status: "PENDING_PAYMENT",
      paymentStatus: "UNPAID",
    });

    await assert.rejects(
      () => invoiceService.generateAppointmentInvoice(patientId, String(appointment._id)),
      /available only after payment is confirmed/,
    );

    // Another patient's request must never see this appointment.
    await assert.rejects(
      () => invoiceService.generateAppointmentInvoice("other-patient", String(appointment._id)),
      /Appointment not found/,
    );

    await models.PaymentModel.create({
      transactionId: "CS-INVOICE-TXN-1",
      appointmentId: appointment._id,
      patientId,
      doctorId: doctor._id,
      amount: doctor.consultationFee,
      currency: "BDT",
      status: "PAID",
      gateway: "SSLCOMMERZ",
      paidAt: new Date("2026-12-20T10:00:00Z"),
    });
    await models.AppointmentModel.updateOne(
      { _id: appointment._id },
      { $set: { paymentStatus: "PAID", status: "CONFIRMED" } },
    );

    const invoice = await invoiceService.generateAppointmentInvoice(patientId, String(appointment._id));
    assert.equal(invoice.buffer.subarray(0, 5).toString(), "%PDF-");
    assert.match(invoice.filename, /^CareSync-Invoice-CS-INVOICE-TEST-1\.pdf$/);

    const text = extractPdfText(invoice.buffer);
    assert.ok(text.includes("Test Patient"));
    assert.ok(text.includes(doctor.licenseNumber));
    assert.ok(text.includes("CS-INVOICE-TXN-1"));
    assert.ok(text.includes("PAID - Server-verified"));
    assert.ok(text.includes("Fee breakdown"));
  });
});
