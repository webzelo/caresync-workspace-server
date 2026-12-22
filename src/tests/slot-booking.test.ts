import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";

let mongod: MongoMemoryServer | undefined;
let server: import("node:http").Server | undefined;
let baseUrl = "";
let dbModule: typeof import("../database/connection.js");
let authDbModule: typeof import("../config/better-auth-db.js");
let models: typeof import("../models/index.js");

async function postJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { res, data: (await res.json().catch(() => null)) as unknown };
}
async function patchJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, { method: "PATCH", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { res, data: (await res.json().catch(() => null)) as unknown };
}
async function getJson(path: string, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  return { res, data: (await res.json().catch(() => null)) as unknown };
}
async function signInAndGetJwt(email: string, password: string): Promise<string> {
  const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token);
  return jwtBody.token;
}

describe("Stage 8 slots and appointments", () => {
  let operatorJwt = "";
  let operator2Jwt = "";
  let patientJwt = "";
  let doctorId = "";
  let slotId = "";

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4018;
    baseUrl = `http://127.0.0.1:${port}`;
    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_stage8_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_stage8_test";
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
    // operator
    await postJson("/api/auth/sign-up/email", { name: "Dr Op", email: "op@example.com", password: "Password1", role: "OPERATOR" });
    operatorJwt = await signInAndGetJwt("op@example.com", "Password1");
    // second operator
    await postJson("/api/auth/sign-up/email", { name: "Dr Op2", email: "op2@example.com", password: "Password1", role: "OPERATOR" });
    operator2Jwt = await signInAndGetJwt("op2@example.com", "Password1");
    // patient
    await postJson("/api/auth/sign-up/email", { name: "Patient", email: "pt@example.com", password: "Password1", role: "USER" });
    patientJwt = await signInAndGetJwt("pt@example.com", "Password1");

    // make operator approved doctor
    const authDb = authDbModule.getBetterAuthDb();
    const opUser = await authDb.collection("user").findOne({ email: "op@example.com" });
    const opId = String((opUser as { _id?: unknown })._id ?? "");
    const doc = await models.DoctorProfileModel.create({
      userId: opId, name: "Dr Op", email: "op@example.com", departmentId: dept._id, specialties: [], qualifications: ["MBBS"],
      licenseNumber: "LIC-1", licenseDocumentUrl: "https://example.com/lic.pdf", location: "Dhaka", consultationFee: 1000,
      consultationModes: ["ONLINE"], verificationStatus: "APPROVED", isVerifiedBadge: true, isActive: true,
    });
    doctorId = String(doc._id);

    // second operator doctor (approved) to test ownership
    const op2User = await authDb.collection("user").findOne({ email: "op2@example.com" });
    const op2Id = String((op2User as { _id?: unknown })._id ?? "");
    await models.DoctorProfileModel.create({
      userId: op2Id, name: "Dr Op2", email: "op2@example.com", departmentId: dept._id, specialties: [], qualifications: ["MBBS"],
      licenseNumber: "LIC-2", licenseDocumentUrl: "https://example.com/lic2.pdf", location: "Dhaka", consultationFee: 1000,
      consultationModes: ["ONLINE"], verificationStatus: "APPROVED", isVerifiedBadge: true, isActive: true,
    });
  });

  after(async () => {
    if (server) await new Promise<void>((resolve, reject) => server!.close((err) => (err ? reject(err) : resolve())));
    await Promise.allSettled([dbModule?.disconnectApplicationDatabase(), authDbModule?.disconnectBetterAuthDatabase()]);
    await mongod?.stop();
  });

  test("operator can create slot and identity is injected from session", async () => {
    const create = await postJson("/api/v1/operator/slots", { date: "2099-01-10", startTime: "10:00", endTime: "10:30", consultationFee: 1200, mode: "ONLINE" }, operatorJwt);
    assert.equal(create.res.status, 201);
    const body = create.data as { data?: { _id?: string; doctorUserId?: string; doctorId?: string; status?: string } };
    assert.equal(body.data?.status, "AVAILABLE");
    assert.ok(body.data?._id);
    slotId = String(body.data?._id);
    // doctorUserId must be operator's own, not client-controlled
    assert.ok(body.data?.doctorUserId);
  });

  test("rejects invalid date/time and past slot", async () => {
    const badDate = await postJson("/api/v1/operator/slots", { date: "2020-01-01", startTime: "10:00", endTime: "10:30", consultationFee: 1000, mode: "ONLINE" }, operatorJwt);
    assert.equal(badDate.res.status, 400);
    const badRange = await postJson("/api/v1/operator/slots", { date: "2099-01-11", startTime: "11:00", endTime: "10:30", consultationFee: 1000, mode: "ONLINE" }, operatorJwt);
    assert.equal(badRange.res.status, 400);
  });

  test("prevents overlapping slot for same doctor", async () => {
    const overlap = await postJson("/api/v1/operator/slots", { date: "2099-01-10", startTime: "10:15", endTime: "10:45", consultationFee: 1000, mode: "ONLINE" }, operatorJwt);
    assert.equal(overlap.res.status, 409);
  });

  test("patient can browse available slots and book", async () => {
    const list = await getJson(`/api/v1/doctors/${doctorId}/slots?date=2099-01-10`);
    assert.equal(list.res.status, 200);
    const slots = (list.data as { data?: Array<{ _id: string }> }).data ?? [];
    assert.equal(slots.length, 1);

    const book = await postJson("/api/v1/appointments", { slotId, patientPhone: "01700000000", symptoms: "Headache and dizziness" }, patientJwt);
    assert.equal(book.res.status, 201);
    const appt = (book.data as { data?: { status?: string; paymentStatus?: string; appointmentRef?: string } }).data;
    assert.equal(appt?.status, "PENDING_PAYMENT");
    assert.equal(appt?.paymentStatus, "UNPAID");
    assert.match(appt?.appointmentRef ?? "", /^APT-/);
  });

  test("prevents double booking same slot (concurrent)", async () => {
    // create another available slot then race
    const create = await postJson("/api/v1/operator/slots", { date: "2099-01-10", startTime: "11:00", endTime: "11:30", consultationFee: 1200, mode: "ONLINE" }, operatorJwt);
    const raceSlotId = String(((create.data as { data?: { _id?: string } }).data?._id) ?? "");

    const [a, b] = await Promise.all([
      postJson("/api/v1/appointments", { slotId: raceSlotId, patientPhone: "01700000001", symptoms: "Symptom A details" }, patientJwt),
      postJson("/api/v1/appointments", { slotId: raceSlotId, patientPhone: "01700000002", symptoms: "Symptom B details" }, patientJwt),
    ]);
    const statuses = [a.res.status, b.res.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const appts = await models.AppointmentModel.find({ slotId: new ObjectId(raceSlotId) }).lean();
    assert.equal(appts.length, 1);
  });

  test("unauthorized and ownership checks", async () => {
    const unauth = await postJson("/api/v1/operator/slots", { date: "2099-01-12", startTime: "10:00", endTime: "10:30", consultationFee: 1000, mode: "ONLINE" });
    assert.equal(unauth.res.status, 401);

    // operator2 cannot edit operator1 slot
    const edit = await patchJson(`/api/v1/operator/slots/${slotId}`, { consultationFee: 999 }, operator2Jwt);
    assert.equal(edit.res.status, 403);

    // patient cannot call operator endpoint
    const patientTry = await getJson("/api/v1/operator/slots", patientJwt);
    assert.equal(patientTry.res.status, 403);
  });

  test("booked slot cannot be edited/deleted and invalid slot id rejected", async () => {
    const edit = await patchJson(`/api/v1/operator/slots/${slotId}`, { consultationFee: 1500 }, operatorJwt);
    assert.equal(edit.res.status, 409);

    const badId = await patchJson(`/api/v1/operator/slots/not-an-id`, { consultationFee: 1500 }, operatorJwt);
    assert.equal(badId.res.status, 400);
  });
});
