import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";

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

async function jsonRequest(path: string, method = "GET", token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const data = (await res.json().catch(() => null)) as unknown;
  return { res, data };
}

async function signUpAndGetJwt(name: string, email: string, role: "USER" | "OPERATOR"): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, email, password: "Password1", role }),
  });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get("set-cookie") ?? "";
  assert.ok(setCookie);
  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  assert.equal(jwtRes.status, 200);
  const body = (await jwtRes.json()) as { token?: string };
  assert.ok(body.token);
  return body.token;
}

describe("CareSync optional feature HTTP routes", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4015;
    baseUrl = `http://127.0.0.1:${port}`;

    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_optional_http_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_optional_http_auth_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";
    process.env.JWT_ISSUER = baseUrl;
    process.env.JWT_AUDIENCE = baseUrl;

    [dbModule, authDbModule, models] = await Promise.all([
      import("../database/connection.js"),
      import("../config/better-auth-db.js"),
      import("../models/index.js"),
    ]);
    await dbModule.connectApplicationDatabase();
    await authDbModule.connectBetterAuthDatabase();
    await (await import("../scripts/seed.js")).seedDatabase();

    const { createApp } = await import("../app.js");
    const app = await createApp();
    server = app.listen(port, "127.0.0.1");
    await new Promise<void>((resolve) => {
      server!.once("listening", () => resolve());
    });
  });

  after(async () => {
    await stopServer();
    await Promise.allSettled([
      dbModule?.disconnectApplicationDatabase(),
      authDbModule?.disconnectBetterAuthDatabase(),
    ]);
    await mongod?.stop();
  });

  test("wishlist routes enforce auth, role, and ownership", async () => {
    const unauth = await jsonRequest("/api/v1/wishlist");
    assert.equal(unauth.res.status, 401);

    const operatorToken = await signUpAndGetJwt("Optional Operator", "op-optional@example.com", "OPERATOR");
    const forbidden = await jsonRequest("/api/v1/wishlist", "GET", operatorToken);
    assert.equal(forbidden.res.status, 403);

    const patientToken = await signUpAndGetJwt("Optional Patient", "patient-optional@example.com", "USER");
    const doctor = await models.DoctorProfileModel.findOne().lean();
    assert.ok(doctor);
    const doctorId = String(doctor._id);

    const empty = await jsonRequest("/api/v1/wishlist", "GET", patientToken);
    assert.equal(empty.res.status, 200);
    assert.deepEqual((empty.data as { data?: unknown[] }).data, []);

    const added = await jsonRequest(`/api/v1/wishlist/${doctorId}`, "POST", patientToken);
    assert.equal(added.res.status, 201);
    const listed = await jsonRequest("/api/v1/wishlist", "GET", patientToken);
    assert.equal((listed.data as { data?: unknown[] }).data?.length, 1);

    const removed = await jsonRequest(`/api/v1/wishlist/${doctorId}`, "DELETE", patientToken);
    assert.equal(removed.res.status, 200);
    const missing = await jsonRequest(`/api/v1/wishlist/${doctorId}`, "DELETE", patientToken);
    assert.equal(missing.res.status, 404);
  });

  test("invoice route enforces auth and rejects invalid ids cleanly", async () => {
    const unauth = await jsonRequest("/api/v1/appointments/me/000000000000000000000000/invoice");
    assert.equal(unauth.res.status, 401);

    const patientToken = await signUpAndGetJwt("Invoice Patient", "invoice-optional@example.com", "USER");
    const notFound = await jsonRequest(
      "/api/v1/appointments/me/000000000000000000000000/invoice",
      "GET",
      patientToken,
    );
    assert.equal(notFound.res.status, 404);

    const invalid = await jsonRequest("/api/v1/appointments/me/not-an-id/invoice", "GET", patientToken);
    assert.equal(invalid.res.status, 400);
  });
});
