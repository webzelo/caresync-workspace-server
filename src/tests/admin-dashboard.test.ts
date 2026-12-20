import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";

type Meta = { page?: number; limit?: number; total?: number; totalPages?: number };
type ApiResult<T = unknown> = {
  success?: boolean;
  data?: T;
  meta?: Meta;
  message?: string;
};
type IdResult = { _id?: string; id?: string };
type AdminUserResult = {
  id?: string;
  email?: string;
  role?: string;
  isActive?: boolean;
};
type OverviewResult = {
  users?: { total?: number; admins?: number; operators?: number; patients?: number; active?: number };
  doctors?: { verified?: number; pending?: number };
  appointments?: { active?: number; total?: number };
  revenue?: { totalRevenue?: number; paidCount?: number };
  topSpecialties?: Array<{ name?: string; doctors?: number }>;
};
type AppointmentResult = {
  _id?: string;
  appointmentRef?: string;
  status?: string;
};
type PaymentResult = {
  transactionId?: string;
  amount?: number;
  status?: string;
  createdAt?: string;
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

const getJson = (path: string, token?: string) => requestJson("GET", path, undefined, token);
const postJson = (path: string, body: unknown, token?: string) => requestJson("POST", path, body, token);
const patchJson = (path: string, body: unknown, token?: string) => requestJson("PATCH", path, body, token);

async function signInAndGetJwt(email: string, password: string): Promise<string> {
  const login = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie") ?? "";
  assert.ok(cookie);
  const tokenRes = await fetch(`${baseUrl}/api/auth/token`, { headers: { cookie } });
  const tokenBody = (await tokenRes.json()) as { token?: string };
  assert.ok(tokenBody.token);
  return tokenBody.token;
}

describe("Stage 12 admin dashboard", () => {
  let adminJwt = "";
  let operatorJwt = "";
  let patientJwt = "";
  let adminUserId = "";
  let operatorUserId = "";
  let patientUserId = "";
  let doctorId = "";
  let doctor2Id = "";
  let departmentId = "";

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const port = 4031;
    baseUrl = `http://127.0.0.1:${port}`;
    process.env.NODE_ENV = "test";
    process.env.PORT = String(port);
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.SERVER_URL = baseUrl;
    process.env.BETTER_AUTH_BASE_URL = baseUrl;
    process.env.BETTER_AUTH_SECRET = "test-secret-0123456789-test-secret";
    process.env.MONGODB_URI = mongod.getUri();
    process.env.MONGODB_DB_NAME = "cs12";
    process.env.BETTER_AUTH_DB_NAME = "cs12";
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

    const authDb = authDbModule.getBetterAuthDb();
    await postJson("/api/auth/sign-up/email", { name: "Admin", email: "admin@cs12.com", password: "Password1", role: "USER" });
    await postJson("/api/auth/sign-up/email", { name: "Dr Admin Test", email: "operator@cs12.com", password: "Password1", role: "OPERATOR" });
    await postJson("/api/auth/sign-up/email", { name: "Patient One", email: "patient@cs12.com", password: "Password1", role: "USER" });
    await postJson("/api/auth/sign-up/email", { name: "Patient Two", email: "patient2@cs12.com", password: "Password1", role: "USER" });
    await authDb.collection("user").updateOne({ email: "admin@cs12.com" }, { $set: { role: "ADMIN" } });

    adminJwt = await signInAndGetJwt("admin@cs12.com", "Password1");
    operatorJwt = await signInAndGetJwt("operator@cs12.com", "Password1");
    patientJwt = await signInAndGetJwt("patient@cs12.com", "Password1");

    const findUser = async (email: string) => authDb.collection("user").findOne({ email });
    adminUserId = String((await findUser("admin@cs12.com"))?._id ?? "");
    operatorUserId = String((await findUser("operator@cs12.com"))?._id ?? "");
    patientUserId = String((await findUser("patient@cs12.com"))?._id ?? "");

    const dept = await models.DepartmentModel.create({ name: "Cardiology", slug: "cardiology", isActive: true });
    departmentId = String(dept._id);

    const doctorSeeds = [
      { name: "Dr Cardio", email: "doctor1@cs12.com", userId: operatorUserId, specialties: ["Cardiology", "Telemedicine"] },
      { name: "Dr Neuro", email: "doctor2@cs12.com", userId: String(new ObjectId()), specialties: ["Cardiology", "Neurology"] },
    ];
    const doctors = await Promise.all(doctorSeeds.map((seed) => models.DoctorProfileModel.create({
      userId: seed.userId,
      name: seed.name,
      email: seed.email,
      departmentId: dept._id,
      specialties: seed.specialties,
      qualifications: ["MBBS"],
      licenseNumber: `LIC-${seed.name}`,
      licenseDocumentUrl: "https://example.com/license.pdf",
      location: "Dhaka",
      consultationFee: 1000,
      consultationModes: ["ONLINE"],
      verificationStatus: "APPROVED",
      isVerifiedBadge: true,
      isActive: true,
    })));
    doctorId = String(doctors[0]!._id);
    doctor2Id = String(doctors[1]!._id);

    const patientId = patientUserId;
    const appointmentSeeds = [
      { ref: "APT-STAGE12-1", status: "CONFIRMED", paymentStatus: "PAID", doctor: doctors[0]!, date: "2099-04-01" },
      { ref: "APT-STAGE12-2", status: "IN_PROGRESS", paymentStatus: "PAID", doctor: doctors[1]!, date: "2099-04-02" },
      { ref: "APT-STAGE12-3", status: "CANCELLED", paymentStatus: "UNPAID", doctor: doctors[0]!, date: "2099-04-03" },
    ] as const;
    const appointments = await Promise.all(appointmentSeeds.map((seed) => models.AppointmentModel.create({
      appointmentRef: seed.ref,
      patientId,
      patientName: "Patient One",
      patientEmail: "patient@cs12.com",
      doctorId: seed.doctor._id,
      doctorUserId: seed.doctor.userId,
      slotId: new ObjectId(),
      departmentId: dept._id,
      date: seed.date,
      startTime: "10:00",
      endTime: "10:30",
      mode: "ONLINE",
      consultationFee: 1000,
      status: seed.status,
      paymentStatus: seed.paymentStatus,
      attendanceStatus: "NOT_MARKED",
    })));

    await Promise.all([
      models.PaymentModel.create({
        transactionId: "STAGE12-TXN-1",
        appointmentId: appointments[0]!._id,
        patientId,
        doctorId: doctors[0]!._id,
        amount: 1200,
        currency: "BDT",
        status: "PAID",
        gateway: "SSLCOMMERZ",
      }),
      models.PaymentModel.create({
        transactionId: "STAGE12-TXN-2",
        appointmentId: appointments[1]!._id,
        patientId,
        doctorId: doctors[1]!._id,
        amount: 800,
        currency: "BDT",
        status: "PAID",
        gateway: "SSLCOMMERZ",
      }),
      models.PaymentModel.create({
        transactionId: "STAGE12-TXN-FAIL",
        appointmentId: appointments[2]!._id,
        patientId,
        doctorId: doctors[0]!._id,
        amount: 500,
        currency: "BDT",
        status: "FAILED",
        gateway: "SSLCOMMERZ",
      }),
    ]);
  });

  after(async () => {
    if (server) await new Promise<void>((resolve, reject) => server!.close((err) => err ? reject(err) : resolve()));
    await Promise.allSettled([dbModule?.disconnectApplicationDatabase(), authDbModule?.disconnectBetterAuthDatabase()]);
    await mongod?.stop();
  });

  test("protects admin endpoints and blocks self-assigned roles", async () => {
    const unauth = await getJson("/api/v1/admin/overview");
    assert.equal(unauth.res.status, 401);

    const patient = await getJson("/api/v1/admin/overview", patientJwt);
    assert.equal(patient.res.status, 403);
    const operator = await getJson("/api/v1/admin/users", operatorJwt);
    assert.equal(operator.res.status, 403);

    const escalation = await patchJson("/api/v1/me", { role: "ADMIN" }, patientJwt);
    assert.equal(escalation.res.status, 400);
    const me = await getJson("/api/v1/me", patientJwt);
    const meData = me.data.data as AdminUserResult | undefined;
    assert.equal(meData?.role, "USER");
  });

  test("aggregates platform overview statistics", async () => {
    const res = await getJson("/api/v1/admin/overview", adminJwt);
    assert.equal(res.res.status, 200);
    const data = res.data.data as OverviewResult | undefined;

    assert.ok((data?.users?.total ?? 0) >= 4);
    assert.equal(data?.users?.admins, 1);
    assert.ok((data?.users?.operators ?? 0) >= 1);
    assert.ok((data?.users?.patients ?? 0) >= 2);
    assert.ok((data?.doctors?.verified ?? 0) >= 2);
    assert.ok((data?.appointments?.active ?? 0) >= 2);
    assert.equal(data?.revenue?.totalRevenue, 2000);
    assert.equal(data?.revenue?.paidCount, 2);

    const cardio = data?.topSpecialties?.find((item) => item.name === "Cardiology");
    assert.equal(cardio?.doctors, 2);
  });

  test("lists users with pagination, filtering, and safe role/status updates", async () => {
    const page = await getJson("/api/v1/admin/users?page=1&limit=2", adminJwt);
    assert.equal(page.res.status, 200);
    assert.equal((page.data.data as AdminUserResult[] | undefined)?.length, 2);
    assert.ok((page.data.meta?.total ?? 0) >= 4);
    assert.ok((page.data.meta?.totalPages ?? 0) >= 2);

    const filtered = await getJson("/api/v1/admin/users?role=USER&isActive=true", adminJwt);
    const filteredItems = filtered.data.data as AdminUserResult[] | undefined;
    assert.ok((filteredItems?.length ?? 0) > 0);
    assert.ok(filteredItems!.every((item) => item.role === "USER" && item.isActive === true));

    const searched = await getJson("/api/v1/admin/users?search=patient2", adminJwt);
    const searchedItems = searched.data.data as AdminUserResult[] | undefined;
    assert.ok(searchedItems?.some((item) => item.email === "patient2@cs12.com"));

    const promoted = await patchJson(`/api/v1/admin/users/${patientUserId}/role`, { role: "OPERATOR" }, adminJwt);
    assert.equal(promoted.res.status, 200);
    assert.equal((promoted.data.data as AdminUserResult | undefined)?.role, "OPERATOR");

    const selfDemote = await patchJson(`/api/v1/admin/users/${adminUserId}/role`, { role: "USER" }, adminJwt);
    assert.equal(selfDemote.res.status, 409);
    const stillAdmin = await getJson("/api/v1/me", adminJwt);
    assert.equal(((stillAdmin.data.data as AdminUserResult | undefined)?.role), "ADMIN");

    const deactivated = await patchJson(`/api/v1/admin/users/${patientUserId}/status`, { isActive: false, reason: "QA hold" }, adminJwt);
    assert.equal(deactivated.res.status, 200);
    assert.equal((deactivated.data.data as AdminUserResult | undefined)?.isActive, false);

    const blocked = await getJson("/api/v1/me", patientJwt);
    assert.equal(blocked.res.status, 403);

    const selfDeactivate = await patchJson(`/api/v1/admin/users/${adminUserId}/status`, { isActive: false }, adminJwt);
    assert.equal(selfDeactivate.res.status, 409);

    const reactivated = await patchJson(`/api/v1/admin/users/${patientUserId}/status`, { isActive: true }, adminJwt);
    assert.equal(reactivated.res.status, 200);
    assert.equal((reactivated.data.data as AdminUserResult | undefined)?.isActive, true);

    const restored = await patchJson(`/api/v1/admin/users/${patientUserId}/role`, { role: "USER" }, adminJwt);
    assert.equal(restored.res.status, 200);
  });

  test("manages doctor verification and suspension status", async () => {
    const approved = await getJson("/api/v1/admin/management/doctors?status=APPROVED&limit=5", adminJwt);
    assert.equal(approved.res.status, 200);
    const approvedItems = approved.data.data as IdResult[] | undefined;
    assert.ok(approvedItems?.some((item) => item._id === doctorId));

    const suspended = await patchJson(`/api/v1/admin/doctors/${doctorId}/status`, { isActive: false, reason: "Credential review" }, adminJwt);
    assert.equal(suspended.res.status, 200);

    const suspendedList = await getJson("/api/v1/admin/management/doctors?status=SUSPENDED", adminJwt);
    const suspendedItems = suspendedList.data.data as IdResult[] | undefined;
    assert.ok(suspendedItems?.some((item) => item._id === doctorId));

    const reactivated = await patchJson(`/api/v1/admin/doctors/${doctorId}/status`, { isActive: true }, adminJwt);
    assert.equal(reactivated.res.status, 200);

    const rejected = await patchJson(`/api/v1/admin/doctors/${doctor2Id}/verify`, { action: "REJECT", verificationNote: "Incomplete license" }, adminJwt);
    assert.equal(rejected.res.status, 200);
    const reapproved = await patchJson(`/api/v1/admin/doctors/${doctor2Id}/verify`, { action: "APPROVE", verificationNote: "Resolved", isVerifiedBadge: true }, adminJwt);
    assert.equal(reapproved.res.status, 200);
  });

  test("monitors appointments and audits transactions with server-side pagination", async () => {
    const appointments = await getJson("/api/v1/admin/appointments?page=1&limit=2", adminJwt);
    assert.equal(appointments.res.status, 200);
    assert.equal((appointments.data.data as AppointmentResult[] | undefined)?.length, 2);
    assert.equal(appointments.data.meta?.total, 3);

    const confirmed = await getJson("/api/v1/admin/appointments?status=CONFIRMED", adminJwt);
    const confirmedItems = confirmed.data.data as AppointmentResult[] | undefined;
    assert.ok(confirmedItems?.every((item) => item.status === "CONFIRMED"));

    const searched = await getJson("/api/v1/admin/appointments?search=APT-STAGE12-2", adminJwt);
    const searchedItems = searched.data.data as AppointmentResult[] | undefined;
    assert.ok(searchedItems?.some((item) => item.appointmentRef === "APT-STAGE12-2"));

    const paid = await getJson("/api/v1/admin/transactions?status=PAID&limit=5", adminJwt);
    assert.equal(paid.res.status, 200);
    const paidItems = paid.data.data as PaymentResult[] | undefined;
    assert.equal(paidItems?.length, 2);
    assert.ok(paidItems!.every((item) => item.status === "PAID"));
    assert.ok(paidItems!.every((item) => Boolean(item.transactionId && item.amount && item.createdAt)));

    const audit = await getJson("/api/v1/admin/transactions?search=STAGE12-TXN-FAIL", adminJwt);
    const auditItems = audit.data.data as PaymentResult[] | undefined;
    assert.equal(auditItems?.length, 1);
    assert.equal(auditItems![0]!.status, "FAILED");
  });

  test("manages departments and clinics with paginated tables", async () => {
    const newDepartment = await postJson(
      "/api/v1/admin/departments",
      { name: "Dermatology", description: "Skin care", isActive: true },
      adminJwt,
    );
    assert.equal(newDepartment.res.status, 201);

    const departments = await getJson("/api/v1/admin/management/departments?search=Dermatology", adminJwt);
    const departmentItems = departments.data.data as IdResult[] | undefined;
    assert.equal(departmentItems?.length, 1);

    const departmentIdToToggle = departmentItems![0]!._id!;
    const toggledDepartment = await patchJson(
      `/api/v1/admin/departments/${departmentIdToToggle}`,
      { isActive: false },
      adminJwt,
    );
    assert.equal(toggledDepartment.res.status, 200);

    const newClinic = await postJson(
      "/api/v1/admin/clinics",
      {
        name: "Stage 12 Skin Clinic",
        slug: "stage-12-skin-clinic",
        address: { line1: "1 Skin Road", city: "Dhaka", country: "Bangladesh" },
        departmentIds: [departmentId],
        isActive: true,
      },
      adminJwt,
    );
    assert.equal(newClinic.res.status, 201);

    const clinics = await getJson("/api/v1/admin/management/clinics?search=Stage%2012", adminJwt);
    const clinicItems = clinics.data.data as IdResult[] | undefined;
    assert.equal(clinicItems?.length, 1);

    const toggledClinic = await patchJson(
      `/api/v1/admin/clinics/${clinicItems![0]!._id!}`,
      { isActive: false },
      adminJwt,
    );
    assert.equal(toggledClinic.res.status, 200);
  });
});
