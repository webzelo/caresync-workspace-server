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

async function stopServer() {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((err) => (err ? reject(err) : resolve()));
    });
    server = undefined;
  }
}

async function postJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as unknown;
  return { res, data };
}

async function patchJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as unknown;
  return { res, data };
}

async function getJson(path: string, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  const data = (await res.json().catch(() => null)) as unknown;
  return { res, data };
}

async function signInAndGetJwt(email: string, password: string): Promise<string> {
  const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200, "login should succeed");
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  assert.ok(setCookie, "login should set cookie");
  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  assert.equal(jwtRes.status, 200);
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token);
  return jwtBody.token;
}

describe("Stage 7 doctor/clinic verification workflow", () => {
  let departmentId = "";
  let clinicId = "";
  let operatorJwt = "";
  let adminJwt = "";
  let doctorProfileId = "";

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4012;
    baseUrl = `http://127.0.0.1:${port}`;

    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_stage7_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_stage7_test";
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

    // Seed department + clinic
    const dept = await models.DepartmentModel.create({
      name: "Cardiology",
      slug: "cardiology",
      description: "Heart care",
      icon: "HeartPulse",
      isActive: true,
    });
    departmentId = String(dept._id);
    const clinic = await models.ClinicModel.create({
      name: "CareSync Heart Center",
      slug: "caresync-heart-center",
      address: { line1: "12 Health Ave", city: "Dhaka", country: "Bangladesh" },
      isActive: true,
    });
    clinicId = String(clinic._id);

    // Register operator
    const opRes = await postJson("/api/auth/sign-up/email", {
      name: "Dr. Test Operator",
      email: "doctor@example.com",
      password: "Password1",
      role: "OPERATOR",
    });
    assert.equal(opRes.res.status, 200);
    operatorJwt = await signInAndGetJwt("doctor@example.com", "Password1");

    // Register admin-eligible account then promote in DB (admin cannot self-register)
    const adminRes = await postJson("/api/auth/sign-up/email", {
      name: "Admin User",
      email: "admin@example.com",
      password: "Password1",
      role: "USER",
    });
    assert.equal(adminRes.res.status, 200);
    const authDb = authDbModule.getBetterAuthDb();
    await authDb.collection("user").updateOne({ email: "admin@example.com" }, { $set: { role: "ADMIN" } });
    adminJwt = await signInAndGetJwt("admin@example.com", "Password1");
  });

  after(async () => {
    await stopServer();
    await Promise.allSettled([dbModule?.disconnectApplicationDatabase(), authDbModule?.disconnectBetterAuthDatabase()]);
    await mongod?.stop();
  });

  test("operator can create doctor profile (pending) and cannot self-verify", async () => {
    const create = await postJson(
      "/api/v1/me/doctor-profile",
      {
        name: "Dr. Test Operator",
        phone: "+8801700000000",
        profileImageUrl: "https://example.com/doc.jpg",
        bio: "Cardiologist",
        departmentId,
        clinicId,
        specialties: ["Interventional Cardiology"],
        qualifications: ["MBBS", "FCPS"],
        licenseNumber: "BMDC-12345",
        licenseDocumentUrl: "https://example.com/license.pdf",
        clinicName: "CareSync Heart Center",
        clinicAddress: "12 Health Ave, Dhaka",
        location: "Dhaka",
        consultationFee: 1200,
        consultationModes: ["ONLINE", "IN_PERSON"],
        experienceYears: 8,
      },
      operatorJwt,
    );
    assert.equal(create.res.status, 201);
    const body = create.data as { data?: { verificationStatus?: string; isVerifiedBadge?: boolean; _id?: string } };
    assert.equal(body.data?.verificationStatus, "PENDING");
    assert.equal(body.data?.isVerifiedBadge, false);
    doctorProfileId = String(body.data?._id ?? "");
    assert.ok(ObjectId.isValid(doctorProfileId));

    // operator cannot access admin verify endpoint
    const forbidden = await patchJson(`/api/v1/admin/doctors/${doctorProfileId}/verify`, { action: "APPROVE" }, operatorJwt);
    assert.equal(forbidden.res.status, 403);
  });

  test("pending unverified doctor is not listed publicly", async () => {
    const featured = await getJson("/api/v1/doctors/featured");
    assert.equal(featured.res.status, 200);
    const body = featured.data as { data?: unknown[] };
    assert.equal(Array.isArray(body.data) ? body.data.length : -1, 0);

    const search = await getJson("/api/v1/doctors/search?name=Test");
    assert.equal(search.res.status, 200);
    const searchBody = search.data as { meta?: { total?: number } };
    assert.equal(searchBody.meta?.total, 0);
  });

  test("admin can view pending application and approve it", async () => {
    const list = await getJson("/api/v1/admin/doctors?status=PENDING", adminJwt);
    assert.equal(list.res.status, 200);
    const listBody = list.data as { data?: Array<{ _id?: string; verificationStatus?: string }> };
    assert.ok((listBody.data?.length ?? 0) >= 1);
    assert.equal(listBody.data?.[0]?.verificationStatus, "PENDING");

    const detail = await getJson(`/api/v1/admin/doctors/${doctorProfileId}`, adminJwt);
    assert.equal(detail.res.status, 200);

    const approve = await patchJson(
      `/api/v1/admin/doctors/${doctorProfileId}/verify`,
      { action: "APPROVE", verificationNote: "Credentials verified", isVerifiedBadge: true },
      adminJwt,
    );
    assert.equal(approve.res.status, 200);
    const approved = approve.data as { data?: { verificationStatus?: string; isVerifiedBadge?: boolean } };
    assert.equal(approved.data?.verificationStatus, "APPROVED");
    assert.equal(approved.data?.isVerifiedBadge, true);
  });

  test("approved active doctor appears in public listings", async () => {
    const featured = await getJson("/api/v1/doctors/featured");
    assert.equal(featured.res.status, 200);
    const body = featured.data as { data?: Array<{ name?: string; verified?: boolean }> };
    assert.equal(body.data?.length, 1);
    assert.equal(body.data?.[0]?.name, "Dr. Test Operator");
    assert.equal(body.data?.[0]?.verified, true);

    const search = await getJson("/api/v1/doctors/search?city=Dhaka&department=cardiology");
    assert.equal(search.res.status, 200);
    const searchBody = search.data as { meta?: { total?: number }; data?: Array<{ name?: string }> };
    assert.equal(searchBody.meta?.total, 1);
    assert.equal(searchBody.data?.[0]?.name, "Dr. Test Operator");
  });

  test("admin can suspend and reactivate doctor; suspended doctor hidden from public", async () => {
    const suspend = await patchJson(
      `/api/v1/admin/doctors/${doctorProfileId}/status`,
      { isActive: false, reason: "Policy violation review" },
      adminJwt,
    );
    assert.equal(suspend.res.status, 200);
    const suspended = suspend.data as { data?: { isActive?: boolean } };
    assert.equal(suspended.data?.isActive, false);

    const featured = await getJson("/api/v1/doctors/featured");
    const body = (featured.data as { data?: unknown[] }).data ?? [];
    assert.equal(body.length, 0);

    const reactivate = await patchJson(
      `/api/v1/admin/doctors/${doctorProfileId}/status`,
      { isActive: true },
      adminJwt,
    );
    assert.equal(reactivate.res.status, 200);
    const active = reactivate.data as { data?: { isActive?: boolean } };
    assert.equal(active.data?.isActive, true);
  });

  test("operator update resubmits profile for review (badge cleared)", async () => {
    const update = await patchJson(
      "/api/v1/me/doctor-profile",
      { bio: "Updated bio", consultationFee: 1500 },
      operatorJwt,
    );
    assert.equal(update.res.status, 200);
    const updated = update.data as { data?: { verificationStatus?: string; isVerifiedBadge?: boolean; consultationFee?: number } };
    assert.equal(updated.data?.verificationStatus, "PENDING");
    assert.equal(updated.data?.isVerifiedBadge, false);
    assert.equal(updated.data?.consultationFee, 1500);
  });

  test("admin can reject application", async () => {
    const reject = await patchJson(
      `/api/v1/admin/doctors/${doctorProfileId}/verify`,
      { action: "REJECT", verificationNote: "License document unclear" },
      adminJwt,
    );
    assert.equal(reject.res.status, 200);
    const rejected = reject.data as { data?: { verificationStatus?: string; isVerifiedBadge?: boolean; verificationNote?: string } };
    assert.equal(rejected.data?.verificationStatus, "REJECTED");
    assert.equal(rejected.data?.isVerifiedBadge, false);
    assert.match(rejected.data?.verificationNote ?? "", /License/);
  });
});
