import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod: MongoMemoryServer | undefined;
let connection: typeof import("../database/connection.js");
let seed: typeof import("../scripts/seed.js");
let service: typeof import("../modules/public/public-doctors.service.js");
let models: typeof import("../models/index.js");

describe("CareSync public specialist catalogue", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_specialists_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_specialists_auth_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";

    [connection, seed, service, models] = await Promise.all([
      import("../database/connection.js"),
      import("../scripts/seed.js"),
      import("../modules/public/public-doctors.service.js"),
      import("../models/index.js"),
    ]);

    await seed.seedDatabase();
  });

  after(async () => {
    await Promise.allSettled([connection?.disconnectApplicationDatabase()]);
    await mongod?.stop();
  });

  test("seeds 15 approved specialists across the existing departments", async () => {
    const doctors = await models.DoctorProfileModel.find().lean();
    const departments = await models.DepartmentModel.find().lean();

    assert.equal(doctors.length, 15);
    assert.equal(departments.length, 6);
    assert.ok(
      doctors.every(
        (doctor) =>
          doctor.verificationStatus === "APPROVED" &&
          doctor.isActive &&
          doctor.isVerifiedBadge,
      ),
    );

    const departmentIds = new Set(departments.map((department) => String(department._id)));
    assert.ok(doctors.every((doctor) => departmentIds.has(String(doctor.departmentId))));
  });

  test("every seeded specialist has bookable future slots", async () => {
    const doctors = await models.DoctorProfileModel.find().select("_id").lean();
    const slots = await models.SlotModel.find().lean();

    assert.equal(slots.length, doctors.length * 4);

    for (const doctor of doctors) {
      const doctorSlots = slots.filter(
        (slot) => String(slot.doctorId) === String(doctor._id),
      );
      assert.equal(doctorSlots.length, 4);
      assert.ok(doctorSlots.some((slot) => slot.status === "AVAILABLE"));
    }
  });

  test("featured specialists returns all 15 approved doctors", async () => {
    const doctors = await service.findFeaturedDoctors(15);

    assert.equal(doctors.length, 15);
    assert.ok(doctors.every((doctor) => doctor.verified));
    assert.ok(doctors.every((doctor) => doctor.id.length > 0));
    assert.ok(doctors.every((doctor) => doctor.profileUrl?.startsWith("/doctors/")));
  });

  test("public doctor detail returns the profile behind a specialist card", async () => {
    const [seedDoctor] = await models.DoctorProfileModel.find().limit(1).lean();
    assert.ok(seedDoctor);

    const doctor = await service.findPublicDoctorById(String(seedDoctor._id));

    assert.ok(doctor);
    assert.equal(doctor.name, seedDoctor.name);
    assert.equal(doctor.specialization, "Cardiology");
    assert.ok(doctor.qualifications.length > 0);
    assert.ok(doctor.specialties.length > 0);
    assert.ok(doctor.consultationModes.length > 0);
    assert.ok(doctor.consultationFee >= 0);
  });

  test("public doctor detail rejects invalid and hidden doctor IDs", async () => {
    const invalid = await service.findPublicDoctorById("not-an-object-id");
    assert.equal(invalid, null);

    const cardiology = await models.DepartmentModel.findOne({ slug: "cardiology" });
    assert.ok(cardiology);

    const hidden = await models.DoctorProfileModel.create({
      userId: "hidden-doctor-user",
      name: "Dr Hidden",
      email: "hidden.doctor@caresync.example",
      departmentId: cardiology._id,
      licenseNumber: "BMDC-DHA-HIDDEN",
      licenseDocumentUrl: "https://caresync.example/licenses/hidden-doctor.jpg",
      location: "Dhaka",
      consultationFee: 500,
      consultationModes: ["ONLINE"],
      verificationStatus: "PENDING",
    });

    const result = await service.findPublicDoctorById(String(hidden._id));
    assert.equal(result, null);
  });

  test("specialist search applies department, city, fee range, sorting, and pagination", async () => {
    const parsed = service.doctorSearchQuerySchema.parse({
      department: "cardiology",
      city: "Dhaka",
      minFee: 700,
      maxFee: 1200,
      sort: "fee-asc",
      page: 1,
      limit: 1,
    });

    const firstPage = await service.searchDoctorProfiles(parsed);
    assert.equal(firstPage.total, 2);
    assert.equal(firstPage.doctors.length, 1);
    assert.equal(firstPage.doctors[0]?.name, "Dr. Ayesha Rahman");
    assert.equal(firstPage.doctors[0]?.consultationFee, 900);

    const secondPage = await service.searchDoctorProfiles({
      ...parsed,
      page: 2,
    });
    assert.equal(secondPage.doctors.length, 1);
    assert.equal(secondPage.doctors[0]?.name, "Dr. Moushumi Roy");
    assert.equal(secondPage.doctors[0]?.consultationFee, 1150);
  });
});
