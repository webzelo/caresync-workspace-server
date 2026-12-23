import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod: MongoMemoryServer | undefined;
let server: import("node:http").Server | undefined;
let baseUrl = "";
let dbModule: typeof import("../database/connection.js");
let authDbModule: typeof import("../config/better-auth-db.js");

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { res, data };
}

async function signInAndGetJwt(email: string, password: string) {
  const login = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie") ?? "";
  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie: setCookie } });
  assert.equal(jwtRes.status, 200);
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token);
  return jwtBody.token;
}

async function signUpAndGetJwt(name: string, email: string, password: string) {
  const signUp = await requestJson("POST", "/api/auth/sign-up/email", {
    name,
    email,
    password,
  });
  assert.equal(signUp.res.status, 200);
  return signInAndGetJwt(email, password);
}

describe("Contact tickets, patient profile bio/avatar, and admin bootstrap", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4020;
    baseUrl = `http://127.0.0.1:${port}`;

    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-contact-profile";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_contact_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_contact_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";
    process.env.JWT_ISSUER = baseUrl;
    process.env.JWT_AUDIENCE = baseUrl;
    delete process.env.IMGBB_API_KEY;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    dbModule = await import("../database/connection.js");
    authDbModule = await import("../config/better-auth-db.js");
    await dbModule.connectApplicationDatabase();
    await authDbModule.connectBetterAuthDatabase();

    const { createApp } = await import("../app.js");
    const app = await createApp();
    server = app.listen(port, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", () => resolve()));
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await Promise.allSettled([
      dbModule?.disconnectApplicationDatabase(),
      authDbModule?.disconnectBetterAuthDatabase(),
    ]);
    await mongod?.stop();
  });

  test("submits a support ticket publicly and exposes it only to admins", async () => {
    const invalid = await requestJson("POST", "/api/v1/support-tickets", {
      name: "A",
      email: "not-an-email",
      subject: "Hi",
      message: "short",
    });
    assert.equal(invalid.res.status, 400);

    const created = await requestJson("POST", "/api/v1/support-tickets", {
      name: "Fatima Rahman",
      email: "fatima@example.com",
      subject: "Appointment confirmation help",
      message: "I need help confirming my cardiology appointment payment.",
    });
    assert.equal(created.res.status, 201);
    const ticket = created.data?.data as { status?: string; subject?: string } | undefined;
    assert.equal(ticket?.status, "OPEN");
    assert.equal(ticket?.subject, "Appointment confirmation help");

    const unauth = await requestJson("GET", "/api/v1/admin/support-tickets");
    assert.equal(unauth.res.status, 401);

    const patientJwt = await signUpAndGetJwt("Patient One", "patient-contact@example.com", "Password1");
    const forbidden = await requestJson("GET", "/api/v1/admin/support-tickets", undefined, patientJwt);
    assert.equal(forbidden.res.status, 403);

    process.env.ADMIN_EMAIL = "admin@caresync.com";
    process.env.ADMIN_PASSWORD = "Admin@1234";
    const { bootstrapAdmin } = await import("../scripts/bootstrap-admin.js");
    await bootstrapAdmin();
    const adminJwt = await signInAndGetJwt("admin@caresync.com", "Admin@1234");
    const adminProfile = await requestJson("GET", "/api/v1/me", undefined, adminJwt);
    assert.equal((adminProfile.data?.data as { role?: string } | undefined)?.role, "ADMIN");

    const listed = await requestJson("GET", "/api/v1/admin/support-tickets", undefined, adminJwt);
    assert.equal(listed.res.status, 200);
    const items = listed.data?.data as Array<{ subject?: string }> | undefined;
    assert.ok(Array.isArray(items));
    assert.ok(items.some((item) => item.subject === "Appointment confirmation help"));
  });

  test("updates patient bio/avatar fields and opens ImgBB upload to authenticated users", async () => {
    const patientJwt = await signUpAndGetJwt("Patient Two", "patient-bio@example.com", "Password1");

    const updated = await requestJson(
      "PATCH",
      "/api/v1/me",
      {
        name: "Patient Two",
        phone: "+8801711000000",
        bio: "Managing blood pressure with regular follow-ups.",
        image: "https://example.com/avatar.png",
        profileImageUrl: "https://example.com/avatar.png",
      },
      patientJwt,
    );
    assert.equal(updated.res.status, 200);
    const profile = updated.data?.data as { bio?: string; phone?: string; image?: string } | undefined;
    assert.equal(profile?.bio, "Managing blood pressure with regular follow-ups.");
    assert.equal(profile?.image, "https://example.com/avatar.png");

    const me = await requestJson("GET", "/api/v1/me", undefined, patientJwt);
    assert.equal((me.data?.data as { bio?: string } | undefined)?.bio, "Managing blood pressure with regular follow-ups.");

    const escalation = await requestJson("PATCH", "/api/v1/me", { role: "ADMIN" }, patientJwt);
    assert.equal(escalation.res.status, 400);

    const upload = await requestJson(
      "POST",
      "/api/v1/uploads/image",
      { imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" },
      patientJwt,
    );
    // Missing IMGBB_API_KEY yields 503, not 403 — the role guard permits patients.
    assert.equal(upload.res.status, 503);
  });
});
