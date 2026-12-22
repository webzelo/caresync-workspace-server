import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";

type ApiResult<T = unknown> = { success?: boolean; data?: T; message?: string };
type IdResult = { _id?: string; id?: string };
type AppointmentResult = {
  _id?: string;
  status?: string;
  attendanceStatus?: string;
  doctorId?: string;
  patientId?: string;
  consultationNote?: string;
};
type DashboardResult = {
  counts?: { total?: number; pending?: number; inProgress?: number; completed?: number; cancelled?: number };
  revenue?: { totalRevenue?: number; paidCount?: number };
  feedback?: { averageRating?: number | null; totalReviews?: number };
};
type AnalyticsResult = {
  totals?: { totalAppointments?: number; totalRevenue?: number };
  revenueByMonth?: Array<{ revenue?: number }>;
  appointmentStats?: Array<{ status?: string; count?: number }>;
};

let mongod: MongoMemoryServer | undefined;
let server: import("node:http").Server | undefined;
let baseUrl = "";
let dbModule: typeof import("../database/connection.js");
let authDbModule: typeof import("../config/better-auth-db.js");
let models: typeof import("../models/index.js");

async function requestJson(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { res, data: (await res.json().catch(() => null)) as ApiResult };
}
const postJson = (path: string, body: unknown, token?: string) => requestJson("POST", path, body, token);
const patchJson = (path: string, body: unknown, token?: string) => requestJson("PATCH", path, body, token);
const putJson = (path: string, body: unknown, token?: string) => requestJson("PUT", path, body, token);
const getJson = (path: string, token?: string) => requestJson("GET", path, undefined, token);

async function signInAndGetJwt(email: string, password: string) {
  const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token);
  return jwtBody.token;
}

describe("Stage 11 operator dashboard", () => {
  let op1 = "";
  let op2 = "";
  let patientJwt = "";
  let op1UserId = "";
  let op2UserId = "";
  let patientId = "";
  let doctor1Id = new ObjectId();
  let appointment1Id = "";
  let appointment2Id = "";
  let cancelSlotId = "";
  let cancelAppointmentId = "";

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4030;
    baseUrl = `http://127.0.0.1:${port}`;
    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "cs11";
    process.env.BETTER_AUTH_DB_NAME = "cs11";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";
    process.env.JWT_ISSUER = baseUrl;
    process.env.JWT_AUDIENCE = baseUrl;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    dbModule = await import("../database/connection.js");
    authDbModule = await import("../config/better-auth-db.js");
    models = await import("../models/index.js");
    await dbModule.connectApplicationDatabase();
    await authDbModule.connectBetterAuthDatabase();
    const { createApp } = await import("../app.js");
    const app = await createApp();
    server = app.listen(port, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", () => resolve()));

    const dept = await models.DepartmentModel.create({ name: "Cardiology", slug: "cardiology", isActive: true });
    await postJson("/api/auth/sign-up/email", { name: "Dr One", email: "op1@cs11.com", password: "Password1", role: "OPERATOR" });
    await postJson("/api/auth/sign-up/email", { name: "Dr Two", email: "op2@cs11.com", password: "Password1", role: "OPERATOR" });
    await postJson("/api/auth/sign-up/email", { name: "Patient One", email: "patient@cs11.com", password: "Password1", role: "USER" });
    op1 = await signInAndGetJwt("op1@cs11.com", "Password1");
    op2 = await signInAndGetJwt("op2@cs11.com", "Password1");
    patientJwt = await signInAndGetJwt("patient@cs11.com", "Password1");

    const authDb = authDbModule.getBetterAuthDb();
    const op1User = await authDb.collection("user").findOne({ email: "op1@cs11.com" });
    const op2User = await authDb.collection("user").findOne({ email: "op2@cs11.com" });
    const patientUser = await authDb.collection("user").findOne({ email: "patient@cs11.com" });
    op1UserId = String((op1User as { _id?: unknown } | null)?._id ?? "");
    op2UserId = String((op2User as { _id?: unknown } | null)?._id ?? "");
    patientId = String((patientUser as { _id?: unknown } | null)?._id ?? "");

    const createDoctor = async (userId: string, name: string, email: string) => models.DoctorProfileModel.create({
      userId,
      name,
      email,
      departmentId: dept._id,
      specialties: [],
      qualifications: ["MBBS"],
      licenseNumber: `LIC-${name}`,
      licenseDocumentUrl: "https://example.com/license.pdf",
      location: "Dhaka",
      consultationFee: 1200,
      consultationModes: ["ONLINE"],
      verificationStatus: "APPROVED",
      isVerifiedBadge: true,
      isActive: true,
    });
    const doctor1 = await createDoctor(op1UserId, "Dr One", "op1@cs11.com");
    const doctor2 = await createDoctor(op2UserId, "Dr Two", "op2@cs11.com");
    doctor1Id = doctor1._id;

    const slot1 = await postJson("/api/v1/operator/slots", { date: "2099-03-01", startTime: "10:00", endTime: "10:30", consultationFee: 1200, mode: "ONLINE" }, op1);
    const slot2 = await postJson("/api/v1/operator/slots", { date: "2099-03-01", startTime: "11:00", endTime: "11:30", consultationFee: 1200, mode: "ONLINE" }, op2);
    const cancelSlot = await postJson("/api/v1/operator/slots", { date: "2099-03-01", startTime: "12:00", endTime: "12:30", consultationFee: 1200, mode: "ONLINE" }, op1);
    const slot1Id = (slot1.data.data as IdResult | undefined)?._id ?? "";
    const slot2Id = (slot2.data.data as IdResult | undefined)?._id ?? "";
    cancelSlotId = (cancelSlot.data.data as IdResult | undefined)?._id ?? "";

    const baseAppointment = {
      patientId,
      patientName: "Patient One",
      patientEmail: "patient@cs11.com",
      doctorId: doctor1._id,
      doctorUserId: op1UserId,
      departmentId: dept._id,
      date: "2099-03-01",
      startTime: "10:00",
      endTime: "10:30",
      mode: "ONLINE" as const,
      consultationFee: 1200,
      status: "PENDING_PAYMENT" as const,
      paymentStatus: "UNPAID" as const,
      attendanceStatus: "NOT_MARKED" as const,
    };
    const appt1 = await models.AppointmentModel.create({
      ...baseAppointment,
      appointmentRef: "APT-STAGE11-1",
      slotId: new ObjectId(slot1Id),
      symptoms: "Chest discomfort",
      patientPhone: "01700000000",
      medicalHistoryNote: " Hypertension",
    });
    const appt2 = await models.AppointmentModel.create({
      ...baseAppointment,
      appointmentRef: "APT-STAGE11-2",
      doctorId: doctor2._id,
      doctorUserId: op2UserId,
      slotId: new ObjectId(slot2Id),
      startTime: "11:00",
      endTime: "11:30",
    });
    const cancelAppt = await models.AppointmentModel.create({
      ...baseAppointment,
      appointmentRef: "APT-STAGE11-CANCEL",
      slotId: new ObjectId(cancelSlotId),
      startTime: "12:00",
      endTime: "12:30",
    });
    appointment1Id = String(appt1._id);
    appointment2Id = String(appt2._id);
    cancelAppointmentId = String(cancelAppt._id);

    await models.PaymentModel.create({
      transactionId: "STAGE11-TXN-1",
      appointmentId: appt1._id,
      patientId,
      doctorId: doctor1._id,
      amount: 1200,
      currency: "BDT",
      status: "PAID",
      gateway: "SSLCOMMERZ",
      paidAt: new Date(),
    });
    await models.ReviewModel.create({
      appointmentId: appt1._id,
      doctorId: doctor1._id,
      patientId,
      rating: 5,
      comment: "Clear guidance",
      isVisible: true,
    });
  });

  after(async () => {
    if (server) await new Promise<void>((resolve, reject) => server!.close((err) => err ? reject(err) : resolve()));
    await Promise.allSettled([dbModule?.disconnectApplicationDatabase(), authDbModule?.disconnectBetterAuthDatabase()]);
    await mongod?.stop();
  });

  test("protects operator endpoints and enforces doctor ownership", async () => {
    const unauth = await getJson("/api/v1/operator/dashboard");
    assert.equal(unauth.res.status, 401);

    const wrongRole = await getJson("/api/v1/operator/dashboard", patientJwt);
    assert.equal(wrongRole.res.status, 403);

    const otherAppointment = await getJson(`/api/v1/operator/appointments/${appointment2Id}`, op1);
    assert.equal(otherAppointment.res.status, 404);

    const myAppointment = await getJson(`/api/v1/operator/appointments/${appointment1Id}`, op1);
    assert.equal(myAppointment.res.status, 200);

    const queue = await getJson("/api/v1/operator/queue", op1);
    const items = (queue.data.data as IdResult[] | undefined) ?? [];
    assert.ok(items.some((item) => item._id === appointment1Id));
    assert.ok(!items.some((item) => item._id === appointment2Id));
  });

  test("returns doctor-scoped dashboard and aggregation analytics", async () => {
    const dashboard = await getJson("/api/v1/operator/dashboard", op1);
    assert.equal(dashboard.res.status, 200);
    const dash = dashboard.data.data as DashboardResult | undefined;
    assert.equal(dash?.counts?.total, 2);
    assert.equal(dash?.revenue?.totalRevenue, 1200);
    assert.equal(dash?.feedback?.totalReviews, 1);
    assert.equal(dash?.feedback?.averageRating, 5);

    const otherDash = await getJson("/api/v1/operator/dashboard", op2);
    const otherDashData = otherDash.data.data as DashboardResult | undefined;
    assert.equal(otherDashData?.revenue?.totalRevenue, 0);
    assert.equal(otherDashData?.feedback?.totalReviews, 0);

    const analytics = await getJson("/api/v1/operator/analytics", op1);
    assert.equal(analytics.res.status, 200);
    const stats = analytics.data.data as AnalyticsResult | undefined;
    assert.equal(stats?.totals?.totalAppointments, 2);
    assert.equal(stats?.totals?.totalRevenue, 1200);
    assert.equal(stats?.revenueByMonth?.[0]?.revenue, 1200);
    assert.ok((stats?.appointmentStats ?? []).some((entry) => entry.status === "PENDING_PAYMENT"));

    const otherAnalytics = await getJson("/api/v1/operator/analytics", op2);
    const otherStats = otherAnalytics.data.data as AnalyticsResult | undefined;
    assert.deepEqual(otherStats?.revenueByMonth ?? [], []);

    const reviews = await getJson("/api/v1/operator/reviews", op1);
    const reviewData = reviews.data.data as { summary?: { total?: number; averageRating?: number | null } } | undefined;
    assert.equal(reviewData?.summary?.total, 1);
  });

  test("enforces appointment status transitions and attendance rules", async () => {
    const skip = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/status`, { status: "COMPLETED" }, op1);
    assert.equal(skip.res.status, 409);

    const confirm = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/status`, { status: "CONFIRMED" }, op1);
    assert.equal(confirm.res.status, 200);
    assert.equal((confirm.data.data as AppointmentResult | undefined)?.status, "CONFIRMED");

    const attendance = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/attendance`, { attendanceStatus: "PRESENT" }, op1);
    assert.equal(attendance.res.status, 200);

    const skipComplete = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/status`, { status: "COMPLETED" }, op1);
    assert.equal(skipComplete.res.status, 409);

    const start = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/status`, { status: "IN_PROGRESS" }, op1);
    assert.equal(start.res.status, 200);

    const complete = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/status`, { status: "COMPLETED" }, op1);
    assert.equal(complete.res.status, 200);
    assert.equal((complete.data.data as AppointmentResult | undefined)?.attendanceStatus, "PRESENT");

    const backwards = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/status`, { status: "IN_PROGRESS" }, op1);
    assert.equal(backwards.res.status, 409);

    const lateAttendance = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/attendance`, { attendanceStatus: "ABSENT" }, op1);
    assert.equal(lateAttendance.res.status, 409);
  });

  test("stores consultation notes and prescriptions only for owned consultations", async () => {
    const tooEarly = await patchJson(`/api/v1/operator/appointments/${appointment2Id}/note`, { doctorNote: "Too early" }, op1);
    assert.equal(tooEarly.res.status, 404);

    const note = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/note`, { doctorNote: "Rest and hydrate." }, op1);
    assert.equal(note.res.status, 200);
    assert.equal((note.data.data as AppointmentResult | undefined)?.consultationNote, "Rest and hydrate.");

    const otherNote = await patchJson(`/api/v1/operator/appointments/${appointment1Id}/note`, { doctorNote: "Spoof" }, op2);
    assert.equal(otherNote.res.status, 404);

    const prescription = await putJson(`/api/v1/operator/appointments/${appointment1Id}/prescription`, {
      diagnosis: "Acute fatigue",
      medications: [{ name: "Paracetamol", dosage: "500mg", duration: "3 days", instruction: "After meals" }],
      advice: "Review symptoms in 3 days.",
      followUpDate: "2099-04-01",
      doctorId: "000000000000000000000000",
      patientId: "spoofed",
    }, op1);
    assert.equal(prescription.res.status, 200);
    const rx = prescription.data.data as { doctorId?: string; patientId?: string; diagnosis?: string } | undefined;
    assert.equal(rx?.doctorId, String(doctor1Id));
    assert.equal(rx?.patientId, patientId);
    assert.equal(rx?.diagnosis, "Acute fatigue");

    const otherPrescription = await putJson(`/api/v1/operator/appointments/${appointment1Id}/prescription`, { diagnosis: "Spoof" }, op2);
    assert.equal(otherPrescription.res.status, 404);
  });

  test("downloads an owned consultation document", async () => {
    const res = await fetch(`${baseUrl}/api/v1/operator/appointments/${appointment1Id}/document`, {
      headers: { authorization: `Bearer ${op1}` },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-disposition") ?? "", /attachment/);
    const html = await res.text();
    assert.match(html, /Patient One/);
    assert.match(html, /Acute fatigue/);
    assert.match(html, /Rest and hydrate\./);

    const unauth = await fetch(`${baseUrl}/api/v1/operator/appointments/${appointment1Id}/document`);
    assert.equal(unauth.status, 401);

    const other = await fetch(`${baseUrl}/api/v1/operator/appointments/${appointment1Id}/document`, {
      headers: { authorization: `Bearer ${op2}` },
    });
    assert.equal(other.status, 404);
  });

  test("cancelling releases the slot and blocks further transitions", async () => {
    const cancel = await patchJson(`/api/v1/operator/appointments/${cancelAppointmentId}/status`, {
      status: "CANCELLED",
      cancelReason: "Patient unavailable",
    }, op1);
    assert.equal(cancel.res.status, 200);
    assert.equal((cancel.data.data as AppointmentResult | undefined)?.status, "CANCELLED");

    const slot = await models.SlotModel.findById(new ObjectId(cancelSlotId)).lean();
    assert.equal(slot?.status, "AVAILABLE");

    const revive = await patchJson(`/api/v1/operator/appointments/${cancelAppointmentId}/status`, { status: "CONFIRMED" }, op1);
    assert.equal(revive.res.status, 409);
  });
});
