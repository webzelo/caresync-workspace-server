import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";

type ApiResult<T = unknown> = { success?: boolean; data?: T; message?: string };
type IdResult = { _id?: string; id?: string };

let mongod: MongoMemoryServer | undefined;
let server: import("node:http").Server | undefined;
let baseUrl = "";
let dbModule: typeof import("../database/connection.js");
let authDbModule: typeof import("../config/better-auth-db.js");
let models: typeof import("../models/index.js");

async function postJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { res, data: (await res.json().catch(() => null)) as ApiResult };
}
async function patchJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, { method: "PATCH", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { res, data: (await res.json().catch(() => null)) as ApiResult };
}
async function getJson(path: string, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  return { res, data: (await res.json().catch(() => null)) as ApiResult };
}
async function signIn(email: string, password: string) {
  const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token);
  return jwtBody.token;
}

describe("Stage 10 patient dashboard isolation", () => {
  let p1 = ""; let p2 = ""; let op = ""; let appointmentId = ""; let paymentId = "";

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4026; baseUrl = `http://127.0.0.1:${port}`;
    process.env.NODE_ENV = "test"; process.env.PORT = String(port); process.env.CLIENT_URL = "http://localhost:3000"; process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl; process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri(); process.env.MONGODB_DB_NAME = "cs10"; process.env.BETTER_AUTH_DB_NAME = "cs10";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false"; process.env.JWT_ISSUER = baseUrl; process.env.JWT_AUDIENCE = baseUrl;
    delete process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_SECRET;
    dbModule = await import("../database/connection.js"); authDbModule = await import("../config/better-auth-db.js"); models = await import("../models/index.js");
    await dbModule.connectApplicationDatabase(); await authDbModule.connectBetterAuthDatabase();
    const { createApp } = await import("../app.js"); const app = await createApp(); server = app.listen(port, "127.0.0.1");
    await new Promise<void>((r) => server!.once("listening", () => r()));

    const dept = await models.DepartmentModel.create({ name: "Cardiology", slug: "cardiology", isActive: true });
    await postJson("/api/auth/sign-up/email", { name: "Op", email: "op@x.com", password: "Password1", role: "OPERATOR" });
    await postJson("/api/auth/sign-up/email", { name: "P1", email: "p1@x.com", password: "Password1", role: "USER" });
    await postJson("/api/auth/sign-up/email", { name: "P2", email: "p2@x.com", password: "Password1", role: "USER" });
    op = await signIn("op@x.com", "Password1"); p1 = await signIn("p1@x.com", "Password1"); p2 = await signIn("p2@x.com", "Password1");
    const authDb = authDbModule.getBetterAuthDb(); const opUser = await authDb.collection("user").findOne({ email: "op@x.com" });
    const opId = String((opUser as { _id?: unknown } | null)?._id ?? "");
    const doc = await models.DoctorProfileModel.create({ userId: opId, name: "Dr Op", email: "op@x.com", departmentId: dept._id, specialties: [], qualifications: ["MBBS"], licenseNumber: "L1", licenseDocumentUrl: "https://example.com/l.pdf", location: "Dhaka", consultationFee: 1000, consultationModes: ["ONLINE"], verificationStatus: "APPROVED", isVerifiedBadge: true, isActive: true });
    const slotRes = await postJson("/api/v1/operator/slots", { date: "2099-02-01", startTime: "10:00", endTime: "10:30", consultationFee: 1000, mode: "ONLINE" }, op);
    const slotId = (slotRes.data.data as IdResult | undefined)?._id ?? "";
    const book = await postJson("/api/v1/appointments", { slotId, patientPhone: "01700000000", symptoms: "Follow-up consultation" }, p1); appointmentId = (book.data.data as IdResult | undefined)?._id ?? "";
    const me = await getJson("/api/v1/me", p1);
    const patientId = (me.data.data as IdResult | undefined)?.id ?? "";
    const payment = await models.PaymentModel.create({ transactionId: "TXN-1", appointmentId, patientId, doctorId: doc._id, amount: 1000, currency: "BDT", status: "INITIATED", gateway: "SSLCOMMERZ" });
    paymentId = String(payment._id);
  });

  after(async () => { if (server) await new Promise<void>((r, j) => server!.close((e) => e ? j(e) : r())); await Promise.allSettled([dbModule?.disconnectApplicationDatabase(), authDbModule?.disconnectBetterAuthDatabase()]); await mongod?.stop(); });

  test("patient can view own appointments/payments/profile and not others'", async () => {
    const mine = await getJson("/api/v1/appointments/me", p1); assert.equal(mine.res.status, 200); assert.equal((mine.data.data as unknown[] | undefined)?.length, 1);
    const other = await getJson("/api/v1/appointments/me", p2); assert.equal(other.res.status, 200); assert.equal((other.data.data as unknown[] | undefined)?.length, 0);
    const otherDetail = await getJson(`/api/v1/appointments/me/${appointmentId}`, p2); assert.equal(otherDetail.res.status, 404);
    const myPay = await getJson("/api/v1/payments/me", p1); assert.equal(myPay.res.status, 200); assert.equal((myPay.data.data as unknown[] | undefined)?.length, 1);
    const otherPay = await getJson(`/api/v1/payments/me/${paymentId}`, p2); assert.equal(otherPay.res.status, 404);
    const me = await getJson("/api/v1/me", p1); assert.equal(me.res.status, 200); assert.equal((me.data.data as { role?: string } | undefined)?.role, "USER");
  });

  test("patient can cancel only pending appointment and cannot cancel after status change", async () => {
    const cancelOk = await patchJson(`/api/v1/appointments/me/${appointmentId}/cancel`, {}, p1);
    assert.equal(cancelOk.res.status, 200);
    assert.equal((cancelOk.data.data as { status?: string } | undefined)?.status, "CANCELLED");

    const cancelAgain = await patchJson(`/api/v1/appointments/me/${appointmentId}/cancel`, {}, p1);
    assert.equal(cancelAgain.res.status, 409);
  });
});
