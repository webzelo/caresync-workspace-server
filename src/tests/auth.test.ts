import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod: MongoMemoryServer | undefined;
let server: import("node:http").Server | undefined;
let baseUrl = "";
let dbModule: typeof import("../database/connection.js");
let authDbModule: typeof import("../config/better-auth-db.js");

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
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  assert.ok(setCookie);

  const jwtRes = await fetch(`${baseUrl}/api/auth/token`, {
    headers: { cookie: setCookie },
  });
  assert.equal(jwtRes.status, 200);
  const jwtBody = (await jwtRes.json()) as { token?: string };
  assert.ok(jwtBody.token);
  return jwtBody.token;
}

describe("CareSync auth (Better Auth + JWT/JWKS)", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4011;
    baseUrl = `http://127.0.0.1:${port}`;

    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "caresync_auth_test";
    process.env.BETTER_AUTH_DB_NAME = "caresync_auth_test";
    process.env.BETTER_AUTH_USE_TRANSACTIONS = "false";
    process.env.JWT_ISSUER = baseUrl;
    process.env.JWT_AUDIENCE = baseUrl;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    dbModule = await import("../database/connection.js");
    authDbModule = await import("../config/better-auth-db.js");

    await dbModule.connectApplicationDatabase();
    await authDbModule.connectBetterAuthDatabase();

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

  test("registers a USER with email/password and stores USER role", async () => {
    const { res, data } = await postJson("/api/auth/sign-up/email", {
      name: "Test Patient",
      email: "patient@example.com",
      password: "Password1",
      role: "USER",
    });

    assert.equal(res.status, 200);
    const body = data as { user?: { email?: string; id?: string }; token?: string };
    assert.equal(body.user?.email, "patient@example.com");
    assert.ok(body.token);

    const jwt = await signInAndGetJwt("patient@example.com", "Password1");
    const me = await getJson("/api/v1/me", jwt);
    assert.equal(me.res.status, 200);
    const meBody = me.data as { data?: { role?: string; email?: string } };
    assert.equal(meBody.data?.role, "USER");
    assert.equal(meBody.data?.email, "patient@example.com");
  });

  test("registers an OPERATOR and stores OPERATOR role", async () => {
    const { res } = await postJson("/api/auth/sign-up/email", {
      name: "Test Operator",
      email: "operator@example.com",
      password: "Password1",
      role: "OPERATOR",
    });
    assert.equal(res.status, 200);

    const jwt = await signInAndGetJwt("operator@example.com", "Password1");
    const me = await getJson("/api/v1/me", jwt);
    assert.equal(me.res.status, 200);
    const meBody = me.data as { data?: { role?: string } };
    assert.equal(meBody.data?.role, "OPERATOR");
  });

  test("rejects weak passwords (no uppercase/lowercase rule)", async () => {
    const { res, data } = await postJson("/api/auth/sign-up/email", {
      name: "Weak Pass",
      email: "weak@example.com",
      password: "password1",
      role: "USER",
    });
    assert.equal(res.status, 400);
    const body = data as { message?: string };
    assert.match(body.message ?? "", /uppercase|lowercase|Password/i);
  });

  test("rejects self-assigned ADMIN role", async () => {
    const { res, data } = await postJson("/api/auth/sign-up/email", {
      name: "Sneaky Admin",
      email: "adminwannabe@example.com",
      password: "Password1",
      role: "ADMIN",
    });
    assert.equal(res.status, 400);
    const body = data as { message?: string };
    assert.match(body.message ?? "", /USER or OPERATOR/);
  });

  test("logs in with email/password", async () => {
    const { res, data } = await postJson("/api/auth/sign-in/email", {
      email: "patient@example.com",
      password: "Password1",
    });
    assert.equal(res.status, 200);
    const body = data as { user?: { email?: string }; token?: string };
    assert.equal(body.user?.email, "patient@example.com");
    assert.ok(body.token);
  });

  test("issues JWT via Better Auth JWT plugin and verifies via JWKS for protected route", async () => {
    const jwt = await signInAndGetJwt("patient@example.com", "Password1");

    const jwksRes = await fetch(`${baseUrl}/api/auth/jwks`);
    assert.equal(jwksRes.status, 200);
    const jwksBody = (await jwksRes.json()) as { keys?: unknown[] };
    assert.ok(Array.isArray(jwksBody.keys));
    assert.ok(jwksBody.keys.length > 0);

    const me = await getJson("/api/v1/me", jwt);
    assert.equal(me.res.status, 200);
    const meBody = me.data as { success?: boolean; data?: { email?: string; role?: string } };
    assert.equal(meBody.success, true);
    assert.equal(meBody.data?.email, "patient@example.com");
    assert.equal(meBody.data?.role, "USER");
  });

  test("protected route returns 401 without token", async () => {
    const { res, data } = await getJson("/api/v1/protected/ping");
    assert.equal(res.status, 401);
    const body = data as { success?: boolean; message?: string };
    assert.equal(body.success, false);
    assert.match(body.message ?? "", /Missing Bearer token|Authentication/);
  });

  test("protected route returns 401 for invalid token", async () => {
    const { res } = await getJson("/api/v1/protected/ping", "not-a-jwt");
    assert.equal(res.status, 401);
  });

  test("admin route returns 403 for non-admin JWT", async () => {
    const jwt = await signInAndGetJwt("patient@example.com", "Password1");
    const { res, data } = await getJson("/api/v1/admin/probe", jwt);
    assert.equal(res.status, 403);
    const body = data as { success?: boolean; message?: string };
    assert.equal(body.success, false);
    assert.match(body.message ?? "", /Insufficient role/i);
  });

  test("logout clears session (sign-out endpoint responds)", async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "patient@example.com", password: "Password1" }),
    });
    const setCookie = loginRes.headers.get("set-cookie") ?? "";

    const outRes = await fetch(`${baseUrl}/api/auth/sign-out`, {
      method: "POST",
      headers: { cookie: setCookie, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(outRes.status, 200);
    const outBody = (await outRes.json()) as { success?: boolean };
    assert.equal(outBody.success, true);
  });

  test("Google OAuth config is reported when env vars are present", async () => {
    const envModule = await import("../config/env.js");
    const mutableEnv = envModule.env as unknown as Record<string, unknown>;
    const prevId = mutableEnv.GOOGLE_CLIENT_ID;
    const prevSecret = mutableEnv.GOOGLE_CLIENT_SECRET;

    mutableEnv.GOOGLE_CLIENT_ID = "google-client-id.apps.googleusercontent.com";
    mutableEnv.GOOGLE_CLIENT_SECRET = "google-client-secret";

    assert.equal(envModule.isGoogleOAuthConfigured(), true);
    const { getAuthConfigSummary } = await import("../config/auth-policy.js");
    const summary = getAuthConfigSummary();
    assert.equal(summary.googleOAuthConfigured, true);

    mutableEnv.GOOGLE_CLIENT_ID = prevId;
    mutableEnv.GOOGLE_CLIENT_SECRET = prevSecret;
  });
});
