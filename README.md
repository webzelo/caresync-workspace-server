# CareSync Server

Express.js API for CareSync, a role-based telehealth and specialist care booking platform.

## Current Stage

Stage 3 database architecture is implemented with Mongoose application models and a separate official Better Auth MongoDB adapter connection. Authentication endpoints, appointment APIs, and other business APIs are intentionally not implemented yet.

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
| `npm test` | Run database tests against an in-memory MongoDB |
| `npm run test:db` | Run only the database test suite |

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
- Slot save hooks reject overlapping active windows for the same doctor.
- All business schemas include timestamps, enums, and validation constraints.
- Sensitive appointment fields are stored in the correct application collections; no auth or business APIs expose them yet.

## Health Checks

```http
GET /api/health
GET /api/health/database
```

`GET /api/health` includes application and Better Auth database status. `GET /api/health/database` returns database status only. A configured but disconnected database returns HTTP `503`; an unconfigured database is reported as `notConfigured` so the foundation can run before Atlas credentials are added.

## Development Seed

```bash
npm run db:seed
```

The seed script creates six departments, two clinics, four approved doctor profiles, available slots, realistic appointments, payments, a prescription, consultation note, review, support tickets, and a wishlist entry. It is idempotent and uses fictional demo data only.

Better Auth user records are not seeded because authentication is outside this stage.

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
  scripts/               Database check and seed scripts
  tests/                 Database validation, connection, and index tests
  middlewares/           Shared middleware
  utils/                 Shared utilities
```
