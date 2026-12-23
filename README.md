# CareSync Server

Express.js API for CareSync, a role-based telehealth and specialist care booking platform.

## Summary

CareSync Server provides secure REST APIs for authentication/session verification, public specialist discovery, slot/appointment management, SSLCommerz payment verification, operator consultation workflows, admin governance, support tickets, Gemini-powered AI triage, wishlist, and PDF invoice generation.

## Live deployment

- Live API URL: **set after deployment** (add the deployed Render/Vercel URL here before submission)
- Client URL: **set after deployment**

## Demo credentials

- Admin: `admin@caresync.com` / `Admin@1234` (create/confirm with `npm run db:bootstrap-admin` after DB is connected)
- Operator (seeded demo): `ayesha.rahman@caresync.example` / `Password1!`
- Patient: register at `/register` (or create any patient account). For demo, you can use `patient.demo@caresync.example` / `Password1!` after registering.

> Use demo credentials only in the assignment/demo environment. Never hardcode secrets in source.

## Stack

- Node.js + Express.js 5 (TypeScript, strict, ESM)
- MongoDB Atlas / MongoDB-compatible database
- Mongoose (application collections) + official `@better-auth/mongo-adapter` (auth collections)
- Better Auth (email/password + Google OAuth) + JWT/JWKS verification
- Zod validation, SSLCommerz sandbox, Google Gemini (`@google/genai`), ImgBB, PDFKit

## Local setup

```bash
npm install
cp .env.example .env
# fill .env values (MongoDB, Better Auth secret, etc.)
npm run db:check
npm run db:seed
npm run db:bootstrap-admin   # creates/confirms admin@caresync.com
npm run dev
```

Server runs at `http://localhost:4000` by default.

### Environment variables

Copy `.env.example` to `.env`. Required for full functionality:

- `MONGODB_URI`, `MONGODB_DB_NAME` (and optional `BETTER_AUTH_*`)
- `BETTER_AUTH_SECRET` (required in production), `BETTER_AUTH_BASE_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`
- `CLIENT_URL`, `SERVER_URL`, `JWT_ISSUER`, `JWT_AUDIENCE`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Google OAuth; callback: `<SERVER_URL>/api/auth/callback/google`)
- `IMGBB_API_KEY` (profile/avatar uploads)
- `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_SANDBOX=true`
- `GEMINI_API_KEY`, `GEMINI_MODEL` (server-only AI assistant)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` (used by `npm run db:bootstrap-admin`)

Never commit `.env` or real secrets.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start with TypeScript watch mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production server |
| `npm run check` | Typecheck + lint |
| `npm run db:check` | Ping DBs and create indexes |
| `npm run db:seed` | Seed realistic demo data |
| `npm run db:bootstrap-admin` | Create/confirm the admin account from env |
| `npm test` | Run all test suites |
| `npm run test:contact` | Contact ticket + profile bio/upload + admin bootstrap tests |
| `npm run test:optional` | Wishlist + PDF invoice tests |

## Key API areas

Business endpoints are under `/api/v1` (canonical challenge aliases also under `/api`). JSON shape: `{ success, message, data }`. Protected routes require `Authorization: Bearer <jwt>`.

| Area | Endpoints | Access |
|---|---|---|
| Auth/profile | `POST /api/auth/*`, `GET/PATCH /api/v1/me` | Authenticated (PATCH validates allowed fields only) |
| Public | `GET /api/v1/doctors/featured|search|:id|:id/slots`, departments/clinics, testimonials/metrics | Public |
| Support tickets | `POST /api/v1/support-tickets`, `GET /api/v1/admin/support-tickets` | Public submit (rate-limited); admin list |
| Uploads | `POST /api/v1/uploads/image` (ImgBB proxy) | Authenticated users |
| Slots | `POST/GET/PATCH/DELETE /api/v1/operator/slots` (`/api/slots` alias) | Operator |
| Appointments | `POST/GET/PATCH /api/v1/appointments/*` (`/api/appointments` alias) | Patient (owned) |
| Payments | `POST /api/v1/payments/sslcommerz/initiate`, callbacks/ipn, `GET /api/v1/payments/me*` | Patient/server-verified |
| Operator | queue/schedule/analytics/reviews/notes/prescription/document/download | Operator (owned) |
| Admin | overview/users/appointments/transactions/doctor verification/departments/clinics | Admin |
| AI assistant | `POST /api/v1/ai/chat` (Gemini, disclaimer, rate-limited) | Authenticated |
| Wishlist | `GET/POST/DELETE /api/v1/wishlist[/ :doctorId]` | Patient |
| Invoice PDF | `GET /api/v1/appointments/me/:appointmentId/invoice` | Patient (paid + verified) |

Technical challenge endpoints: `GET /api/analytics/operator`, `GET /api/doctors/search`, `/api/slots`, `/api/appointments` (same secured controllers).

## Notes

- Payment status is finalized only from server-side SSLCommerz validation/IPN; callbacks are idempotent.
- Slot/booking creation uses atomic conflict guards to prevent double booking.
- Sensitive medical data is role/ownership protected.
- AI responses include a medical safety disclaimer and are not a diagnosis.
