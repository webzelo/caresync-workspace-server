import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";

interface ApiEnvelope<T = unknown> {
  success?: boolean;
  message?: string;
  data?: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
  };
  error?: unknown;
}

interface AnalyticsData {
  totalRevenue?: number;
  paidCount?: number;
  monthlyAppointmentVolume?: Array<{
    month?: string;
    appointments?: number;
    confirmed?: number;
    completed?: number;
  }>;
  averagePatientRatings?: Array<{
    doctorId?: string;
    doctorName?: string;
    averageRating?: number;
    reviewCount?: number;
  }>;
  totals?: { totalAppointments?: number; totalRevenue?: number };
}

interface BookingData {
  _id?: string;
  doctorId?: string;
  slotId?: string;
  status?: string;
}

interface SlotData {
  _id?: string;
  startTime?: string;
  endTime?: string;
}

interface DoctorSearchRow {
  id?: string;
  name?: string;
  location?: string;
  consultationFee?: number;
  experienceYears?: number;
  ratingAverage?: number;
}

let mongod: MongoMemoryServer | undefined;
let server: import("node:http").Server | undefined;
let baseUrl = "";
let dbModule: typeof import("../database/connection.js");
let authDbModule: typeof import("../config/better-auth-db.js");
let models: typeof import("../models/index.js");

let departmentId: ObjectId;
let operatorUserId = "";
let operatorJwt = "";
let patientUserId = "";
let patientJwt = "";
let adminJwt = "";
let challengeDoctorId = "";

async function requestJson<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  return { res, data: data ?? {} };
}

const getJson = <T = unknown>(path: string, token?: string) =>
  requestJson<T>("GET", path, undefined, token);
const postJson = <T = unknown>(path: string, body: unknown, token?: string) =>
  requestJson<T>("POST", path, body, token);

async function register(email: string, name: string, role: "USER" | "OPERATOR") {
  const { res } = await postJson("/api/auth/sign-up/email", { name, email, password: "Password1", role });
  assert.equal(res.status, 200, `sign-up should succeed for ${email}`);
}

async function signInAndGetJwt(email: string): Promise<string> {
  const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "Password1" }),
  });
  assert.equal(loginRes.status, 200, `login should succeed for ${email}`);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  assert.ok(setCookie, "login should set a cookie");

  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  assert.equal(jwtRes.status, 200);
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token, "Better Auth should issue a JWT");
  return jwtBody.token;
}

async function userIdFor(email: string): Promise<string> {
  const authDb = authDbModule.getBetterAuthDb();
  const user = await authDb.collection("user").findOne({ email });
  assert.ok(user, `auth user ${email} should exist`);
  return String(user._id ?? user.id ?? "");
}

function doctorSeed(overrides: {
  userId: string;
  email: string;
  name: string;
  departmentId: ObjectId;
  fee: number;
  location: string;
  experienceYears: number;
  ratingAverage: number;
  ratingCount?: number;
}) {
  return {
    userId: overrides.userId,
    name: overrides.name,
    email: overrides.email,
    qualifications: ["MBBS", "FCPS"],
    licenseNumber: `LIC-${overrides.userId}`,
    licenseDocumentUrl: "https://example.com/license.pdf",
    departmentId: overrides.departmentId,
    location: overrides.location,
    consultationFee: overrides.fee,
    consultationModes: ["ONLINE" as const],
    experienceYears: overrides.experienceYears,
    verificationStatus: "APPROVED" as const,
    isVerifiedBadge: true,
    isActive: true,
    ratingAverage: overrides.ratingAverage,
    ratingCount: overrides.ratingCount ?? 10,
  };
}

describe("Stage 13 mandatory technical challenges", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4050;
    baseUrl = `http://127.0.0.1:${port}`;

    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_stage13_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_stage13_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";
    process.env.JWT_ISSUER = baseUrl;
    process.env.JWT_AUDIENCE = baseUrl;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.IMGBB_API_KEY;

    dbModule = await import("../database/connection.js");
    authDbModule = await import("../config/better-auth-db.js");
    models = await import("../models/index.js");
    await dbModule.connectApplicationDatabase();
    await authDbModule.connectBetterAuthDatabase();

    const { createApp } = await import("../app.js");
    const app = await createApp();
    server = app.listen(port, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", () => resolve()));

    const department = await models.DepartmentModel.create({
      name: "Cardiology",
      slug: "cardiology",
      isActive: true,
    });
    departmentId = department._id;

    await register("stage13-op@example.com", "Dr Challenge", "OPERATOR");
    operatorUserId = await userIdFor("stage13-op@example.com");
    operatorJwt = await signInAndGetJwt("stage13-op@example.com");

    await register("stage13-patient@example.com", "Challenge Patient", "USER");
    patientUserId = await userIdFor("stage13-patient@example.com");
    patientJwt = await signInAndGetJwt("stage13-patient@example.com");

    await register("stage13-admin@example.com", "Challenge Admin", "USER");
    const authDb = authDbModule.getBetterAuthDb();
    await authDb.collection("user").updateOne(
      { email: "stage13-admin@example.com" },
      { $set: { role: "ADMIN", isActive: true } },
    );
    adminJwt = await signInAndGetJwt("stage13-admin@example.com");

    const doctor = await models.DoctorProfileModel.create(doctorSeed({
      userId: operatorUserId,
      email: "stage13-op@example.com",
      name: "Dr Challenge",
      departmentId,
      fee: 1000,
      location: "Chattogram",
      experienceYears: 10,
      ratingAverage: 0,
      ratingCount: 0,
    }));
    challengeDoctorId = String(doctor._id);
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
      });
      server = undefined;
    }
    await Promise.allSettled([
      dbModule?.disconnectApplicationDatabase(),
      authDbModule?.disconnectBetterAuthDatabase(),
    ]);
    await mongod?.stop();
  });

  test("challenge 1: analytics aggregation returns revenue, monthly volume, and average ratings", async () => {
    const janSlot = await models.SlotModel.create({
      doctorId: new ObjectId(challengeDoctorId),
      doctorUserId: operatorUserId,
      date: "2099-01-15",
      startTime: "10:00",
      endTime: "10:30",
      startAt: new Date(Date.UTC(2099, 0, 15, 10, 0)),
      endAt: new Date(Date.UTC(2099, 0, 15, 10, 30)),
      consultationFee: 500,
      mode: "ONLINE",
    });
    const febSlot = await models.SlotModel.create({
      doctorId: new ObjectId(challengeDoctorId),
      doctorUserId: operatorUserId,
      date: "2099-02-20",
      startTime: "11:00",
      endTime: "11:30",
      startAt: new Date(Date.UTC(2099, 1, 20, 11, 0)),
      endAt: new Date(Date.UTC(2099, 1, 20, 11, 30)),
      consultationFee: 700,
      mode: "ONLINE",
    });

    const janAppointment = await models.AppointmentModel.create({
      appointmentRef: "APT-CH1-JAN",
      patientId: patientUserId,
      patientName: "Challenge Patient",
      patientEmail: "stage13-patient@example.com",
      doctorId: new ObjectId(challengeDoctorId),
      doctorUserId: operatorUserId,
      slotId: janSlot._id,
      departmentId,
      date: "2099-01-15",
      startTime: "10:00",
      endTime: "10:30",
      mode: "ONLINE",
      consultationFee: 500,
      status: "COMPLETED",
      paymentStatus: "PAID",
      attendanceStatus: "PRESENT",
    });
    const febAppointment = await models.AppointmentModel.create({
      appointmentRef: "APT-CH1-FEB",
      patientId: patientUserId,
      patientName: "Challenge Patient",
      patientEmail: "stage13-patient@example.com",
      doctorId: new ObjectId(challengeDoctorId),
      doctorUserId: operatorUserId,
      slotId: febSlot._id,
      departmentId,
      date: "2099-02-20",
      startTime: "11:00",
      endTime: "11:30",
      mode: "ONLINE",
      consultationFee: 700,
      status: "CONFIRMED",
      paymentStatus: "PAID",
      attendanceStatus: "NOT_MARKED",
    });

    await models.PaymentModel.collection.insertOne({
      transactionId: "TXN-CH1-JAN",
      appointmentId: janAppointment._id,
      patientId: patientUserId,
      doctorId: new ObjectId(challengeDoctorId),
      amount: 500,
      currency: "BDT",
      status: "PAID",
      gateway: "SSLCOMMERZ",
      createdAt: new Date(Date.UTC(2099, 0, 15, 12, 0)),
      updatedAt: new Date(Date.UTC(2099, 0, 15, 12, 0)),
    });
    await models.PaymentModel.collection.insertOne({
      transactionId: "TXN-CH1-FEB",
      appointmentId: febAppointment._id,
      patientId: patientUserId,
      doctorId: new ObjectId(challengeDoctorId),
      amount: 700,
      currency: "BDT",
      status: "PAID",
      gateway: "SSLCOMMERZ",
      createdAt: new Date(Date.UTC(2099, 1, 20, 12, 0)),
      updatedAt: new Date(Date.UTC(2099, 1, 20, 12, 0)),
    });

    await models.ReviewModel.create([
      {
        appointmentId: janAppointment._id,
        doctorId: new ObjectId(challengeDoctorId),
        patientId: patientUserId,
        rating: 5,
        isVisible: true,
      },
      {
        appointmentId: febAppointment._id,
        doctorId: new ObjectId(challengeDoctorId),
        patientId: patientUserId,
        rating: 4,
        isVisible: true,
      },
    ]);

    const { res, data } = await getJson<AnalyticsData>("/api/analytics/operator", operatorJwt);
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(data.data?.totalRevenue, 1200);
    assert.equal(data.data?.paidCount, 2);
    assert.equal(data.data?.totals?.totalRevenue, 1200);
    assert.deepEqual(
      data.data?.monthlyAppointmentVolume?.map((row) => [row.month, row.appointments]),
      [["2099-01", 1], ["2099-02", 1]],
    );
    assert.equal(data.data?.monthlyAppointmentVolume?.[0]?.completed, 1);
    assert.equal(data.data?.monthlyAppointmentVolume?.[1]?.confirmed, 1);
    assert.equal(data.data?.averagePatientRatings?.[0]?.averageRating, 4.5);
    assert.equal(data.data?.averagePatientRatings?.[0]?.reviewCount, 2);
    assert.equal(data.data?.averagePatientRatings?.[0]?.doctorId, challengeDoctorId);
  });

  test("challenge 2: concurrent booking and overlapping time ranges are rejected atomically", async () => {
    const created = await postJson<SlotData>("/api/slots", {
      date: "2099-06-01",
      startTime: "10:00",
      endTime: "11:00",
      consultationFee: 1000,
      mode: "ONLINE",
    }, operatorJwt);
    assert.equal(created.res.status, 201);
    const firstSlotId = created.data.data?._id;
    assert.ok(firstSlotId);

    const overlappingCreated = await postJson<SlotData>("/api/slots", {
      date: "2099-06-01",
      startTime: "11:00",
      endTime: "12:00",
      consultationFee: 1000,
      mode: "ONLINE",
    }, operatorJwt);
    assert.equal(overlappingCreated.res.status, 201);
    const overlappingSlotId = overlappingCreated.data.data?._id;
    assert.ok(overlappingSlotId);

    // Seed a legacy/imported overlap that bypasses the operator slot form validation.
    // Booking must still reject it using doctorId + date + time-range checks.
    await models.SlotModel.collection.updateOne(
      { _id: new ObjectId(overlappingSlotId) },
      {
        $set: {
          startTime: "10:30",
          endTime: "11:30",
          startAt: new Date(Date.UTC(2099, 5, 1, 10, 30)),
          endAt: new Date(Date.UTC(2099, 5, 1, 11, 30)),
        },
      },
    );

    const spoofedDoctorId = new ObjectId().toString();
    const [first, second] = await Promise.all([
      postJson<BookingData>("/api/appointments", {
        slotId: firstSlotId,
        doctorId: spoofedDoctorId,
        patientPhone: "01700000000",
        symptoms: "Follow-up consultation",
      }, patientJwt),
      postJson<BookingData>("/api/appointments", {
        slotId: firstSlotId,
        patientPhone: "01700000001",
        symptoms: "Follow-up consultation",
      }, patientJwt),
    ]);

    assert.deepEqual([first.res.status, second.res.status].sort(), [201, 409]);
    const winner = first.res.status === 201 ? first.data.data : second.data.data;
    assert.equal(winner?.doctorId, challengeDoctorId, "doctor identity must come from the slot, not the payload");
    assert.notEqual(winner?.doctorId, spoofedDoctorId);

    const bookedCount = await models.AppointmentModel.countDocuments({ slotId: new ObjectId(firstSlotId) });
    assert.equal(bookedCount, 1, "only one appointment may occupy a slot");

    const overlapAttempt = await postJson(
      "/api/appointments",
      { slotId: overlappingSlotId, patientPhone: "01700000002", symptoms: "Follow-up consultation" },
      patientJwt,
    );
    assert.equal(overlapAttempt.res.status, 409);
    assert.match(overlapAttempt.data.message ?? "", /already booked|no longer available/i);

    const overlappingAppointmentCount = await models.AppointmentModel.countDocuments({
      slotId: new ObjectId(overlappingSlotId),
    });
    assert.equal(overlappingAppointmentCount, 0);

    const invalidSlotId = await postJson(
      "/api/appointments",
      { slotId: "not-an-object-id", patientPhone: "01700000003", symptoms: "Follow-up consultation" },
      patientJwt,
    );
    assert.equal(invalidSlotId.res.status, 400);
  });

  test("challenge 3: JWT role middleware returns 401/403 on protected route families", async () => {
    const patientJwt = await signInAndGetJwt("stage13-patient@example.com");
    const operatorToken = operatorJwt;
    const cases: Array<{
      path: string;
      allowedToken: string;
      forbiddenToken: string;
    }> = [
      { path: "/api/analytics/operator", allowedToken: operatorToken, forbiddenToken: patientJwt },
      { path: "/api/appointments/me", allowedToken: patientJwt, forbiddenToken: operatorToken },
      { path: "/api/slots", allowedToken: operatorToken, forbiddenToken: patientJwt },
      { path: "/api/admin/overview", allowedToken: adminJwt, forbiddenToken: operatorToken },
      { path: "/api/admin/transactions", allowedToken: adminJwt, forbiddenToken: patientJwt },
    ];

    for (const route of cases) {
      const missing = await getJson(route.path);
      assert.equal(missing.res.status, 401, `${route.path} should reject missing token`);

      const invalid = await getJson(route.path, "not-a-valid-jwt");
      assert.equal(invalid.res.status, 401, `${route.path} should reject invalid token`);

      const forbidden = await getJson(route.path, route.forbiddenToken);
      assert.equal(forbidden.res.status, 403, `${route.path} should reject wrong role`);

      const allowed = await getJson(route.path, route.allowedToken);
      assert.notEqual(allowed.res.status, 401, `${route.path} should accept a valid role`);
      assert.notEqual(allowed.res.status, 403, `${route.path} should accept a valid role`);
      assert.equal(allowed.res.status, 200, `${route.path} should be reachable by its allowed role`);
    }
  });

  test("challenge 4: doctor search applies compound filters, sorting, and server-side pagination", async () => {
    const neurology = await models.DepartmentModel.create({
      name: "Neurology",
      slug: "neurology",
      isActive: true,
    });

    const seed = [
      ["search-1@example.com", "Dr Ada", "Cardiology", 800, "Dhaka", 12, 4.8],
      ["search-2@example.com", "Dr Ben", "Cardiology", 1200, "Dhaka", 8, 4.5],
      ["search-3@example.com", "Dr Cy", "Cardiology", 1500, "Chittagong", 15, 4.9],
      ["search-4@example.com", "Dr Dan", "Neurology", 1000, "Dhaka", 6, 4.2],
      ["search-5@example.com", "Dr Eve", "Neurology", 1800, "Sylhet", 20, 4.7],
    ] as const;

    await models.DoctorProfileModel.create(seed.map(([email, name, dept, fee, location, years, rating], index) => {
      const department = dept === "Cardiology" ? departmentId : neurology._id;
      return doctorSeed({
        userId: `search-user-${index + 1}`,
        email,
        name,
        departmentId: department,
        fee,
        location,
        experienceYears: years,
        ratingAverage: rating,
        ratingCount: 20 + index,
      });
    }));

    const filters = "department=cardiology&city=Dhaka&minFee=700&maxFee=1300&sort=fee-asc";
    const page1 = await getJson<DoctorSearchRow[]>(`/api/doctors/search?${filters}&page=1&limit=1`);
    assert.equal(page1.res.status, 200);
    assert.equal(page1.data.meta?.total, 2);
    assert.equal(page1.data.meta?.page, 1);
    assert.equal(page1.data.meta?.limit, 1);
    assert.equal(page1.data.meta?.totalPages, 2);
    assert.equal(page1.data.data?.length, 1);
    assert.equal(page1.data.data?.[0]?.name, "Dr Ada");
    assert.equal(page1.data.data?.[0]?.consultationFee, 800);

    const page2 = await getJson<DoctorSearchRow[]>(`/api/doctors/search?${filters}&page=2&limit=1`);
    assert.equal(page2.res.status, 200);
    assert.equal(page2.data.meta?.total, 2);
    assert.equal(page2.data.data?.length, 1);
    assert.equal(page2.data.data?.[0]?.name, "Dr Ben");
    assert.equal(page2.data.data?.[0]?.consultationFee, 1200);

    const feeDesc = await getJson<DoctorSearchRow[]>("/api/doctors/search?sort=fee-desc&limit=10");
    assert.equal(feeDesc.res.status, 200);
    const fees = (feeDesc.data.data ?? []).map((row) => row.consultationFee ?? 0);
    assert.deepEqual(fees, [...fees].sort((a, b) => b - a));

    const ratingDesc = await getJson<DoctorSearchRow[]>("/api/doctors/search?sort=rating-desc&limit=10");
    assert.equal(ratingDesc.res.status, 200);
    const ratings = (ratingDesc.data.data ?? []).map((row) => row.ratingAverage ?? 0);
    assert.deepEqual(ratings, [...ratings].sort((a, b) => b - a));

    const invalidRange = await getJson("/api/doctors/search?minFee=2000&maxFee=1000");
    assert.equal(invalidRange.res.status, 400);

    const invalidFee = await getJson("/api/doctors/search?minFee=-5");
    assert.equal(invalidFee.res.status, 400);
  });
});
