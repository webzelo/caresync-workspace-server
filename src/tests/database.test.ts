import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import type { Types } from "mongoose";

let mongod: MongoMemoryServer | undefined;
let mongooseInstance: typeof import("mongoose");
let models: typeof import("../models/index.js");
let connection: typeof import("../database/connection.js");
let authDatabase: typeof import("../config/better-auth-db.js");
let collections: typeof import("../config/collections.js");
let healthService: typeof import("../modules/health/health.service.js");
let seed: typeof import("../scripts/seed.js");

let departmentId: Types.ObjectId;
let doctorId: Types.ObjectId;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function assertDefined<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) {
    throw new Error(message);
  }

  return value;
}

describe("CareSync database architecture", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();

    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_auth_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";

    [
      mongooseInstance,
      models,
      connection,
      authDatabase,
      collections,
      healthService,
      seed,
    ] = await Promise.all([
      import("mongoose"),
      import("../models/index.js"),
      import("../database/connection.js"),
      import("../config/better-auth-db.js"),
      import("../config/collections.js"),
      import("../modules/health/health.service.js"),
      import("../scripts/seed.js"),
    ]);

    await connection.connectApplicationDatabase();
    await authDatabase.connectBetterAuthDatabase();

    const department = await new models.DepartmentModel({
      name: "Cardiology",
      slug: "cardiology",
      description: "Heart and cardiovascular care",
      icon: "HeartPulse",
    }).save();
    departmentId = department._id;

    const doctor = await new models.DoctorProfileModel({
      userId: "test-doctor-user",
      name: "Dr. Test Doctor",
      email: "test.doctor@caresync.example",
      departmentId,
      licenseNumber: "TEST-LICENSE-001",
      licenseDocumentUrl: "https://caresync.example/licenses/test-doctor.jpg",
      location: "Dhaka",
      consultationFee: 500,
      consultationModes: ["ONLINE"],
      verificationStatus: "APPROVED",
    }).save();
    doctorId = doctor._id;
  });

  after(async () => {
    await Promise.allSettled([
      connection?.disconnectApplicationDatabase(),
      authDatabase?.disconnectBetterAuthDatabase(),
    ]);
    await mongod?.stop();
  });

  test("connects to the application database", async () => {
    assert.equal(mongooseInstance.default.connection.readyState, 1);

    const health = await connection.getApplicationDatabaseHealth();
    assert.equal(health.status, "connected");
    assert.equal(health.dbName, "caresync_test");
  });

  test("configures the Better Auth adapter connection separately", async () => {
    const client = authDatabase.getBetterAuthMongoClient();
    assert.ok(client);

    const health = await authDatabase.getBetterAuthDatabaseHealth();
    assert.equal(health.status, "connected");
    assert.equal(typeof authDatabase.createBetterAuthAdapterFactory(), "function");

    assert.equal(collections.BETTER_AUTH_COLLECTIONS.user, "user");
    assert.equal(collections.APPLICATION_COLLECTIONS.savedDoctors, "savedDoctors");
  });

  test("validates application models", async () => {
    await assert.rejects(
      () =>
        new models.DoctorProfileModel({
          userId: "invalid-doctor",
          name: "Invalid Doctor",
          email: "invalid-doctor@caresync.example",
          departmentId,
          location: "Dhaka",
          consultationFee: 500,
          consultationModes: ["ONLINE"],
        }).validate(),
      /licenseNumber|licenseDocumentUrl/,
    );

    await assert.rejects(
      () =>
        new models.ReviewModel({
          appointmentId: new mongooseInstance.Types.ObjectId(),
          doctorId,
          patientId: "test-patient",
          rating: 6,
        }).validate(),
      /rating/,
    );
  });

  test("creates unique and query indexes", async () => {
    const slotIndexes = await models.SlotModel.collection.indexes();
    const appointmentIndexes = await models.AppointmentModel.collection.indexes();
    const reviewIndexes = await models.ReviewModel.collection.indexes();
    const doctorIndexes = await models.DoctorProfileModel.collection.indexes();

    assert.ok(
      slotIndexes.some(
        (index) => index.name === "uniq_active_slot_start" && index.unique === true,
      ),
    );
    assert.ok(
      appointmentIndexes.some(
        (index) => index.name === "uniq_active_appointment_slot" && index.unique === true,
      ),
    );
    assert.ok(
      reviewIndexes.some(
        (index) => index.name === "uniq_review_appointment" && index.unique === true,
      ),
    );
    assert.ok(
      doctorIndexes.some(
        (index) => index.name === "uniq_doctor_user" && index.unique === true,
      ),
    );
  });

  test("prevents duplicate and overlapping active slots", async () => {
    const baseSlot = {
      doctorId,
      doctorUserId: "test-doctor-user",
      date: "2026-12-20",
      startTime: "09:00",
      endTime: "10:00",
      consultationFee: 500,
      mode: "ONLINE" as const,
    };

    const firstSlot = await new models.SlotModel(baseSlot).save();
    assert.equal(firstSlot.startAt.toISOString(), "2026-12-20T09:00:00.000Z");
    assert.equal(firstSlot.endAt.toISOString(), "2026-12-20T10:00:00.000Z");

    await assert.rejects(
      () =>
        new models.SlotModel({
          ...baseSlot,
          startTime: "09:30",
          endTime: "10:30",
        }).save(),
      /conflicts with an existing active slot/,
    );

    await assert.rejects(
      () => new models.SlotModel(baseSlot).save(),
      (error: unknown) =>
        isDuplicateKeyError(error) ||
        (error instanceof Error && error.message.includes("conflicts with an existing active slot")),
    );

    const adjacentSlot = await new models.SlotModel({
      ...baseSlot,
      startTime: "10:00",
      endTime: "11:00",
    }).save();
    assert.ok(adjacentSlot._id);

    const cancelledSlot = await new models.SlotModel({
      ...baseSlot,
      status: "CANCELLED",
    }).save();
    assert.ok(cancelledSlot._id);
  });

  test("prevents two active appointments from using the same slot", async () => {
    const slot = assertDefined(
      await models.SlotModel.findOne({ date: "2026-12-20", startTime: "09:00" }).exec(),
      "Slot not found for appointment test",
    );
    const department = assertDefined(
      await models.DepartmentModel.findOne({ slug: "cardiology" }).exec(),
      "Department not found for appointment test",
    );

    const appointmentSeed = {
      appointmentRef: "CS-TEST-1001",
      patientId: "test-patient",
      patientName: "Test Patient",
      patientEmail: "test.patient@caresync.example",
      doctorId,
      doctorUserId: "test-doctor-user",
      slotId: slot._id,
      departmentId: department._id,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      mode: slot.mode,
      consultationFee: slot.consultationFee,
    };

    await new models.AppointmentModel(appointmentSeed).save();

    await assert.rejects(
      () =>
        new models.AppointmentModel({
          ...appointmentSeed,
          appointmentRef: "CS-TEST-1002",
        }).save(),
      isDuplicateKeyError,
    );
  });

  test("seeds realistic development data", async () => {
    const summary = await seed.seedDatabase();

    assert.equal(summary.departments, 6);
    assert.equal(summary.clinics, 2);
    assert.ok(summary.doctors >= 4);
    assert.ok(summary.slots >= 16);
    assert.ok(summary.appointments >= 3);
    assert.ok(summary.payments >= 3);
    assert.ok(summary.prescriptions >= 1);
    assert.ok(summary.consultationNotes >= 1);
    assert.ok(summary.reviews >= 1);
    assert.ok(summary.supportTickets >= 2);
    assert.ok(summary.wishlists >= 1);
  });

  test("reports healthy database checks", async () => {
    const report = await healthService.getHealthReport();

    assert.equal(report.status, "ok");
    assert.equal(report.database.application.status, "connected");
    assert.equal(report.database.auth.status, "connected");
  });
});
