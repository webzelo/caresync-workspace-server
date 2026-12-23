import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  type Role,
} from "../../constants/enums.js";
import { getBetterAuthDb } from "../../config/better-auth-db.js";
import {
  AppointmentModel,
  ClinicModel,
  DepartmentModel,
  DoctorProfileModel,
  PaymentModel,
} from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import {
  buildPaginationMeta,
  paginationSkip,
  paginateDocuments,
  type PaginationOptions,
} from "../../utils/pagination.js";
import type {
  AppointmentListQuery,
  DoctorListQuery,
  AdminListQuery,
  TransactionListQuery,
} from "./admin.schema.js";

type UserDoc = Record<string, unknown> & {
  _id?: ObjectId;
  id?: string;
  name?: string;
  email?: string;
  role?: Role;
  isActive?: boolean;
  profileCompleted?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
};

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  profileCompleted: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface AdminOverview {
  users: {
    total: number;
    active: number;
    admins: number;
    operators: number;
    patients: number;
  };
  doctors: {
    total: number;
    verified: number;
    active: number;
    pending: number;
  };
  appointments: {
    total: number;
    active: number;
    completed: number;
    cancelled: number;
  };
  revenue: {
    totalRevenue: number;
    paidCount: number;
    currency: string;
  };
  revenueByMonth: Array<{ year: number; month: number; revenue: number; payments: number }>;
  topSpecialties: Array<{ name: string; doctors: number }>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function authIdFilter(id: string): Record<string, unknown> {
  const or: Record<string, unknown>[] = [{ id }, { _id: id }];
  if (ObjectId.isValid(id) && id.length === 24) {
    or.push({ _id: new ObjectId(id) });
  }
  return { $or: or };
}

function toAdminUser(doc: UserDoc): AdminUser {
  const rawId = doc._id ?? doc.id;
  const id = rawId instanceof ObjectId ? rawId.toHexString() : String(rawId ?? "");
  return {
    id,
    name: typeof doc.name === "string" ? doc.name : "",
    email: typeof doc.email === "string" ? doc.email : "",
    role: doc.role === "ADMIN" || doc.role === "OPERATOR" || doc.role === "USER" ? doc.role : "USER",
    isActive: typeof doc.isActive === "boolean" ? doc.isActive : true,
    profileCompleted: typeof doc.profileCompleted === "boolean" ? doc.profileCompleted : false,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt : null,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt : null,
  };
}

function paging(query: AdminListQuery, sortField = "createdAt"): PaginationOptions {
  return {
    page: query.page,
    limit: query.limit,
    sort: query.sort,
    sortField,
  };
}

function createdAtRangeFilter(from?: string, to?: string): Record<string, Date> {
  if (!from && !to) return {};
  const range: Record<string, Date> = {};
  if (from) range.$gte = new Date(`${from}T00:00:00.000Z`);
  if (to) range.$lte = new Date(`${to}T23:59:59.999Z`);
  return range;
}

function dateOnlyRangeFilter(from?: string, to?: string): Record<string, string> {
  if (!from && !to) return {};
  const range: Record<string, string> = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return range;
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const userCollection = getBetterAuthDb().collection("user");
  const [userStats] = await userCollection
    .aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ["$isActive", true] }, 1, 0] } },
          admins: { $sum: { $cond: [{ $eq: ["$role", "ADMIN"] }, 1, 0] } },
          operators: { $sum: { $cond: [{ $eq: ["$role", "OPERATOR"] }, 1, 0] } },
          patients: { $sum: { $cond: [{ $eq: ["$role", "USER"] }, 1, 0] } },
        },
      },
      { $project: { _id: 0, total: 1, active: 1, admins: 1, operators: 1, patients: 1 } },
    ])
    .toArray();

  const [doctorStats] = await DoctorProfileModel.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        verified: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$verificationStatus", "APPROVED"] }, { $eq: ["$isVerifiedBadge", true] }] },
              1,
              0,
            ],
          },
        },
        active: { $sum: { $cond: [{ $eq: ["$isActive", true] }, 1, 0] } },
        pending: { $sum: { $cond: [{ $eq: ["$verificationStatus", "PENDING"] }, 1, 0] } },
      },
    },
    { $project: { _id: 0, total: 1, verified: 1, active: 1, pending: 1 } },
  ]);

  const [appointmentStats] = await AppointmentModel.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        active: { $sum: { $cond: [{ $in: ["$status", [...ACTIVE_APPOINTMENT_STATUSES]] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } },
      },
    },
    { $project: { _id: 0, total: 1, active: 1, completed: 1, cancelled: 1 } },
  ]);

  const [revenueStats] = await PaymentModel.aggregate([
    { $match: { status: "PAID" } },
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: "$amount" },
        paidCount: { $sum: 1 },
        currency: { $first: "$currency" },
      },
    },
    { $project: { _id: 0, totalRevenue: 1, paidCount: 1, currency: 1 } },
  ]);

  const revenueByMonth = await PaymentModel.aggregate([
    { $match: { status: "PAID" } },
    {
      $group: {
        _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
        revenue: { $sum: "$amount" },
        payments: { $sum: 1 },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1 } },
    {
      $project: {
        _id: 0,
        year: "$_id.year",
        month: "$_id.month",
        revenue: 1,
        payments: 1,
      },
    },
  ]);

  const topSpecialties = await DoctorProfileModel.aggregate([
    { $match: { verificationStatus: "APPROVED", isActive: true } },
    { $unwind: "$specialties" },
    {
      $group: {
        _id: "$specialties",
        doctorIds: { $addToSet: "$_id" },
      },
    },
    {
      $project: {
        _id: 0,
        name: "$_id",
        doctors: { $size: "$doctorIds" },
      },
    },
    { $sort: { doctors: -1, name: 1 } },
    { $limit: 6 },
  ]);

  return {
    users: {
      total: userStats?.total ?? 0,
      active: userStats?.active ?? 0,
      admins: userStats?.admins ?? 0,
      operators: userStats?.operators ?? 0,
      patients: userStats?.patients ?? 0,
    },
    doctors: {
      total: doctorStats?.total ?? 0,
      verified: doctorStats?.verified ?? 0,
      active: doctorStats?.active ?? 0,
      pending: doctorStats?.pending ?? 0,
    },
    appointments: {
      total: appointmentStats?.total ?? 0,
      active: appointmentStats?.active ?? 0,
      completed: appointmentStats?.completed ?? 0,
      cancelled: appointmentStats?.cancelled ?? 0,
    },
    revenue: {
      totalRevenue: revenueStats?.totalRevenue ?? 0,
      paidCount: revenueStats?.paidCount ?? 0,
      currency: revenueStats?.currency ?? "BDT",
    },
    revenueByMonth,
    topSpecialties,
  };
}

export async function listAdminDoctors(query: DoctorListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.verificationStatus = query.status;
  if (query.departmentId) filter.departmentId = new ObjectId(query.departmentId);
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: regex }, { email: regex }, { licenseNumber: regex }, { location: regex }];
  }

  return paginateDocuments(
    DoctorProfileModel,
    filter,
    paging(query, "updatedAt"),
    ["departmentId", "clinicId"],
  );
}

export async function listAdminUsers(query: import("./admin.schema.js").UserListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.role) filter.role = query.role;
  if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const options = paging(query);
  const collection = getBetterAuthDb().collection("user");
  const [docs, total] = await Promise.all([
    collection
      .find(filter, {
        projection: {
          _id: 1,
          id: 1,
          name: 1,
          email: 1,
          role: 1,
          isActive: 1,
          profileCompleted: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      })
      .sort({ createdAt: options.sort === "asc" ? 1 : -1 })
      .skip(paginationSkip(options))
      .limit(options.limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  return {
    items: docs.map((doc) => toAdminUser(doc as UserDoc)),
    meta: buildPaginationMeta(options, total),
  };
}

async function getUserOrThrow(id: string): Promise<UserDoc> {
  if (!id) throw new AppError(400, "User id is required");
  const user = await getBetterAuthDb().collection("user").findOne(authIdFilter(id));
  if (!user) throw new AppError(404, "User not found");
  return user as UserDoc;
}

function isSelf(user: UserDoc, actorId: string): boolean {
  return String(user._id ?? "") === actorId || String(user.id ?? "") === actorId;
}

export async function setUserRole(
  actorId: string,
  targetId: string,
  role: Role,
): Promise<AdminUser> {
  const user = await getUserOrThrow(targetId);
  const target = toAdminUser(user);

  if (isSelf(user, actorId) && role !== "ADMIN") {
    throw new AppError(409, "You cannot change your own admin role.");
  }

  if (target.role === "ADMIN" && role !== "ADMIN") {
    const adminCount = await getBetterAuthDb()
      .collection("user")
      .countDocuments({ role: "ADMIN", isActive: true });
    if (adminCount <= 1) {
      throw new AppError(409, "At least one active admin must remain.");
    }
  }

  const filter = authIdFilter(targetId);
  await getBetterAuthDb()
    .collection("user")
    .updateOne(filter, {
      $set: {
        role,
        updatedAt: new Date(),
        roleChangedAt: new Date(),
        roleChangedBy: actorId,
      },
    });

  return toAdminUser((await getUserOrThrow(targetId)) as UserDoc);
}

export async function setUserActive(
  actorId: string,
  targetId: string,
  isActive: boolean,
  reason?: string,
): Promise<AdminUser> {
  const user = await getUserOrThrow(targetId);
  const target = toAdminUser(user);

  if (isSelf(user, actorId) && !isActive) {
    throw new AppError(409, "You cannot deactivate your own account.");
  }

  if (target.role === "ADMIN" && !isActive) {
    const adminCount = await getBetterAuthDb()
      .collection("user")
      .countDocuments({ role: "ADMIN", isActive: true });
    if (adminCount <= 1) {
      throw new AppError(409, "At least one active admin must remain.");
    }
  }

  await getBetterAuthDb()
    .collection("user")
    .updateOne(authIdFilter(targetId), {
      $set: {
        isActive,
        updatedAt: new Date(),
        activeChangedAt: new Date(),
        activeChangedBy: actorId,
        ...(reason ? { lastStatusReason: reason } : {}),
      },
    });

  return toAdminUser((await getUserOrThrow(targetId)) as UserDoc);
}

export async function listAdminAppointments(query: AppointmentListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;

  const dateRange = dateOnlyRangeFilter(query.from, query.to);
  if (Object.keys(dateRange).length > 0) filter.date = dateRange;

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { appointmentRef: regex },
      { patientName: regex },
      { patientEmail: regex },
    ];
  }

  return paginateDocuments(AppointmentModel, filter, paging(query, "createdAt"), [
    "departmentId",
  ]);
}

export async function listAdminTransactions(query: TransactionListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;

  const createdRange = createdAtRangeFilter(query.from, query.to);
  if (Object.keys(createdRange).length > 0) filter.createdAt = createdRange;

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ transactionId: regex }, { valId: regex }];
  }

  return paginateDocuments(PaymentModel, filter, paging(query), ["appointmentId"]);
}

export async function listAdminDepartments(query: AdminListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: regex }, { slug: regex }];
  }
  return paginateDocuments(DepartmentModel, filter, paging(query, "name"));
}

export async function listAdminClinics(query: AdminListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: regex }, { slug: regex }, { "address.city": regex }];
  }
  return paginateDocuments(ClinicModel, filter, paging(query, "name"));
}


function generateTemporaryPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = randomBytes(14);
  const base = Array.from(bytes, (b) => chars[b % chars.length]).join("");
  return ("A" + base + "a1!").slice(0, 16);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export async function createSpecialistByAdmin(input: {
  email: string;
  name: string;
  phone?: string;
  profileImageUrl?: string;
  bio?: string;
  departmentId: string;
  clinicId?: string | null;
  specialties?: string[];
  qualifications?: string[];
  licenseNumber: string;
  licenseDocumentUrl: string;
  clinicName?: string;
  clinicAddress?: string;
  location: string;
  consultationFee: number;
  consultationModes: Array<"ONLINE" | "IN_PERSON">;
  experienceYears?: number;
  createInitialSlots?: boolean;
}): Promise<{ doctor: unknown; temporaryPassword: string; userId: string }> {
  const userCollection = getBetterAuthDb().collection("user");
  const email = input.email.trim().toLowerCase();
  const existing = await userCollection.findOne({ email });
  if (existing) {
    throw new AppError(409, "A user with this email already exists.");
  }

  const { getAuth } = await import("../../config/auth.js");
  const auth = await getAuth();
  const temporaryPassword = generateTemporaryPassword();

  const created = await auth.api.signUpEmail({
    body: {
      name: input.name.trim(),
      email,
      password: temporaryPassword,
      role: "OPERATOR",
      ...(input.profileImageUrl ? { image: input.profileImageUrl } : {}),
    } as never,
  });

  const userId = created?.user?.id;
  if (!userId) {
    throw new AppError(500, "Failed to create specialist account.");
  }

  await userCollection.updateOne(
    { id: userId },
    {
      $set: {
        role: "OPERATOR",
        isActive: true,
        profileCompleted: true,
        ...(input.profileImageUrl ? { image: input.profileImageUrl, profileImageUrl: input.profileImageUrl } : {}),
        updatedAt: new Date(),
      },
    },
  );

  const doctor = await DoctorProfileModel.create({
    userId,
    name: input.name.trim(),
    email,
    phone: input.phone,
    profileImageUrl: input.profileImageUrl,
    bio: input.bio,
    departmentId: new ObjectId(input.departmentId),
    clinicId: input.clinicId ? new ObjectId(input.clinicId) : undefined,
    specialties: input.specialties ?? [],
    qualifications: input.qualifications ?? [],
    licenseNumber: input.licenseNumber,
    licenseDocumentUrl: input.licenseDocumentUrl,
    clinicName: input.clinicName,
    clinicAddress: input.clinicAddress,
    location: input.location,
    consultationFee: input.consultationFee,
    consultationModes: input.consultationModes,
    experienceYears: input.experienceYears,
    verificationStatus: "APPROVED",
    isVerifiedBadge: true,
    isActive: true,
  });

  if (input.createInitialSlots !== false) {
    const base = addDays(new Date(), 1);
    const toDate = (d: Date) => d.toISOString().slice(0, 10);
    const slots = [
      { date: toDate(base), startTime: "09:00", endTime: "09:30" },
      { date: toDate(base), startTime: "09:30", endTime: "10:00" },
      { date: toDate(addDays(base, 1)), startTime: "10:00", endTime: "10:30" },
      { date: toDate(addDays(base, 2)), startTime: "11:00", endTime: "11:30" },
    ];
    const { SlotModel } = await import("../../models/index.js");
    for (const s of slots) {
      const startAt = new Date(`${s.date}T${s.startTime}:00.000Z`);
      const endAt = new Date(`${s.date}T${s.endTime}:00.000Z`);
      try {
        await SlotModel.create({
          doctorId: doctor._id as never,
          doctorUserId: userId,
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
          startAt,
          endAt,
          consultationFee: input.consultationFee,
          mode: input.consultationModes.includes("ONLINE") ? "ONLINE" : "IN_PERSON",
          status: "AVAILABLE",
        });
      } catch {
        // ignore slot collisions/duplicates; profile creation already succeeded
      }
    }
  }

  return { doctor: (doctor as { toObject: () => unknown }).toObject(), temporaryPassword, userId };
}

