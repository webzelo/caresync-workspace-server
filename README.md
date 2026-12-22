# CareSync Server

Express.js API for CareSync, a role-based telehealth and specialist care booking platform.

## Current Stage

Stage 13 mandatory technical challenges are implemented. The server includes Better Auth/JWT authentication, role guards, doctor verification workflows, atomic slot/appointment collision protection, patient dashboard APIs, operator consultation management, MongoDB aggregation-based analytics, compound doctor search with server-side pagination, admin-only platform management, and SSLCommerz payment verification. See `docs/technical-challenges.md` for test cases and evidence.

## Stack

- Node.js
- Express.js 5
- TypeScript strict mode with ESM modules
- MongoDB Atlas / MongoDB-compatible database
- Mongoose for application collections
- Official `@better-auth/mongo-adapter` connection configuration for auth collections
- Zod environment validation
- ESLint
- Node test runner with `mongodb-memory-server` for database tests

## Getting Started

```bash
npm install
cp .env.example .env
npm run dev
```

Set `MONGODB_URI` in `.env` before starting with database features enabled. The server starts at `http://localhost:4000` by default.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start with TypeScript watch mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript checks |
| `npm run check` | Run typecheck and lint together |
| `npm run db:check` | Ping MongoDB, verify Better Auth connection, and create indexes |
| `npm run db:seed` | Seed realistic development data |
| `npm test` | Run database, auth, workflow, technical challenge, and public specialist test suites |
| `npm run test:db` | Run only the database test suite |
| `npm run test:auth` | Run only the Better Auth/JWT test suite |
| `npm run test:workflow` | Run doctor, slot/booking, patient, operator, and admin workflow tests |
| `npm run test:challenges` | Run the four mandatory technical challenge tests |
| `npm run test:public` | Run the public specialist catalogue tests |

## Environment

Copy `.env.example` to `.env`:

```dotenv
NODE_ENV=development
PORT=4000
CLIENT_URL=http://localhost:3000

MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/
MONGODB_DB_NAME=caresync
MONGODB_MAX_POOL_SIZE=10
MONGODB_SERVER_SELECTION_TIMEOUT_MS=5000

BETTER_AUTH_MONGODB_URI=
BETTER_AUTH_DB_NAME=caresync
BETTER_AUTH_USE_TRANSACTIONS=false
```

- `MONGODB_URI` is used by Mongoose for application data.
- `BETTER_AUTH_MONGODB_URI` is optional. If it is blank, the official Better Auth adapter uses `MONGODB_URI` through a separate `MongoClient` instance.
- `BETTER_AUTH_USE_TRANSACTIONS` should be `false` for standalone/local MongoDB and may be `true` for Atlas replica sets.
- Never commit `.env` or files containing secrets.

## Database Architecture

### Application collections (Mongoose)

| Collection | Model | Purpose |
|---|---|---|
| `departments` | `Department` | Medical specialties/departments |
| `clinics` | `Clinic` | First-class clinic/provider locations |
| `doctorProfiles` | `DoctorProfile` | Operator professional profiles and verification state |
| `slots` | `Slot` | Doctor availability windows with collision guards |
| `appointments` | `Appointment` | Booking and consultation lifecycle |
| `bookingLocks` | `BookingLock` | Short-lived doctor/date booking serialization tokens |
| `payments` | `Payment` | SSLCommerz transaction/audit records |
| `prescriptions` | `Prescription` | Digital prescriptions |
| `consultationNotes` | `ConsultationNote` | Consultation notes and attachment metadata |
| `reviews` | `Review` | Patient feedback and ratings |
| `supportTickets` | `SupportTicket` | Contact/support submissions |
| `savedDoctors` | `Wishlist` | Patient saved specialists |

### Better Auth collections

The official Better Auth MongoDB adapter owns `user`, `session`, `account`, `verification`, and `jwks` collections using its default singular collection naming. Application models do not redefine auth collections.

### Integrity rules

- Unique indexes enforce department/clinic slugs and names, doctor `userId`, payment `transactionId`, review `appointmentId`, appointment references, and wishlist pairs.
- Partial unique indexes prevent duplicate active slots and duplicate active appointments per slot.
- A compound appointment index supports doctor/date/time collision checks.
- Short-lived `bookingLocks` documents serialize concurrent bookings for the same doctor and date.
- Slot save hooks reject overlapping active windows for the same doctor.
- All business schemas include timestamps, enums, and validation constraints.
- Sensitive appointment fields are exposed only through authenticated, role- and ownership-checked endpoints.

## Health Checks

```http
GET /api/health
GET /api/health/database
```

`GET /api/health` includes application and Better Auth database status. `GET /api/health/database` returns database status only. A configured but disconnected database returns HTTP `503`; an unconfigured database is reported as `notConfigured` so the foundation can run before Atlas credentials are added.

## API overview

Business endpoints are available under `/api/v1`; the mandatory challenge endpoints also have canonical `/api` aliases that call the same controllers. All use the JSON shape `{ success, message, data }`. Protected routes require `Authorization: Bearer <jwt>`; role mismatches return `403` and missing/invalid tokens return `401`.

| Area | Endpoints | Access |
|---|---|---|
| Auth | `GET /api/v1/me`, `PATCH /api/v1/me`, `POST /api/auth/*` | Authenticated user |
| Technical challenge aliases | `GET /api/analytics/operator`, `GET /api/doctors/search`, `POST/GET/PATCH/DELETE /api/slots`, `POST/GET/PATCH /api/appointments`, `GET /api/admin/*` | Role-specific as listed below |
| Public doctors | `GET /api/v1/doctors/featured`, `GET /api/v1/doctors/search`, `GET /api/v1/doctors/:doctorId`, `GET /api/v1/doctors/:id/slots` | Public |
| Operator | `GET /api/v1/operator/dashboard`, `GET /api/v1/operator/queue`, `GET /api/v1/operator/schedule`, `GET /api/v1/operator/analytics`, `GET /api/v1/operator/reviews`, `GET/PATCH/PUT /api/v1/operator/appointments/:id[/status|/attendance|/note|/prescription|/document]` | `OPERATOR`, doctor-owned records only |
| Slots | `POST/GET/PATCH/DELETE /api/v1/operator/slots` | `OPERATOR` |
| Appointments | `POST /api/v1/appointments`, `GET/PATCH /api/v1/appointments/me[...]` | `USER`, patient-owned records only |
| Payments | `GET /api/v1/payments/me`, `GET /api/v1/payments/me/:id`, `GET /api/v1/payments/me/:id/receipt` | `USER`, patient-owned records only |
| Admin | `GET /api/v1/admin/overview`, `GET /api/v1/admin/management/doctors`, `GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/:id/role`, `PATCH /api/v1/admin/users/:id/status`, `GET /api/v1/admin/appointments`, `GET /api/v1/admin/transactions`, `GET /api/v1/admin/management/departments`, `GET /api/v1/admin/management/clinics`, plus legacy doctor verification/department/clinic write endpoints | `ADMIN` |

Operator analytics (`GET /api/analytics/operator`, alias `GET /api/v1/operator/analytics`) uses MongoDB `$match`, `$group`, and `$project` pipelines for `totalRevenue`, `monthlyAppointmentVolume`, and `averagePatientRatings`, plus legacy dashboard summaries. Doctor search (`GET /api/doctors/search`) supports department, name, city, fee-range, sorting, and server-side pagination. Admin overview (`GET /api/v1/admin/overview`) uses the same pipeline primitives for user/doctor/appointment counts, verified revenue, monthly revenue, and top specialties. Paginated list endpoints return `{ success, message, data, meta }` with `page`, `limit`, `total`, and `totalPages`. Role and status changes are guarded against self-modification and against deactivating or demoting the last active admin. Appointment progress follows `PENDING_PAYMENT -> CONFIRMED -> IN_PROGRESS -> COMPLETED`; cancellation is allowed from pending/confirmed states and releases the reserved slot. Challenge test cases and evidence are in `docs/technical-challenges.md`.

## Development Seed

```bash
npm run db:seed
```

The seed script creates six departments, two clinics, 15 approved doctor profiles, available slots, realistic appointments, payments, a prescription, consultation note, review, support tickets, and a wishlist entry. It is idempotent and uses fictional demo data only.

Better Auth user records are created through the sign-up endpoints; the seed script only populates application collections.

## Source Structure

```text
src/
  app.ts                 Express app factory
  server.ts              HTTP server entry point with DB lifecycle
  config/                Environment, collections, and Better Auth DB config
  constants/             Shared enums
  database/              Reusable Mongoose connection and health checks
  models/                Mongoose schemas, interfaces, and indexes
  modules/health/        Health endpoints and service
  modules/auth/          Better Auth profile endpoints
  modules/doctors/       Public doctor profiles and operator profile endpoints
  modules/admin/         Doctor verification and admin management
  modules/slots/         Availability windows and collision guards
  modules/appointments/  Booking and patient appointment lifecycle
  modules/payments/      Patient payment records and receipts
  modules/operator/      Operator dashboard, consultation, and analytics endpoints
  scripts/               Database check and seed scripts
  tests/                 Database, auth, workflow, and technical challenge tests
  middlewares/           Shared middleware
  utils/                 Shared utilities
```
