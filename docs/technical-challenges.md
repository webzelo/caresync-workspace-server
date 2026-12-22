# CareSync Mandatory Technical Challenges — Stage 13

This document records the implemented server behavior, automated test cases, and observed evidence for the four mandatory technical challenges.

All endpoints listed below are real application routes backed by the same controllers/services used by the existing versioned UI routes. `/api/v1/*` remains available for existing clients; the canonical challenge paths are mounted on `/api/*`. No demo-only handlers were added.

## Challenge 1 — MongoDB Aggregation Pipeline

**Endpoint:** `GET /api/analytics/operator`  
**Access:** `Authorization: Bearer <OPERATOR JWT>`  
**Implementation:** `src/modules/operator/operator.service.ts` → `getOperatorAnalytics()`

The service uses MongoDB `$match`, `$group`, and `$project` stages to return:

- `totalRevenue` — sum of `PAID` payments for the authenticated operator's doctor profile.
- `monthlyAppointmentVolume` — appointment count per `YYYY-MM` with confirmed/completed/cancelled breakdown.
- `averagePatientRatings` — average visible patient rating and review count per doctor.
- Backward-compatible `totals`, `appointmentStats`, and `revenueByMonth` fields for the existing dashboard.

An additional route alias exists at `GET /api/v1/operator/analytics` for the current frontend.

### Test cases

File: `src/tests/technical-challenges.test.ts`

1. Seed two appointments for one doctor in `2099-01` and `2099-02`.
2. Seed two verified `PAID` payments totalling `1200`.
3. Seed two visible reviews rated `5` and `4`.
4. Call `GET /api/analytics/operator` with an operator JWT.
5. Assert:
   - HTTP `200`.
   - `totalRevenue === 1200` and `paidCount === 2`.
   - Monthly volume is `[2099-01: 1, 2099-02: 1]` with the expected status breakdown.
   - `averageRating === 4.5`, `reviewCount === 2`, and the doctor ID is correct.

### Evidence

```text
[GET] /api/analytics/operator -> 200 (30ms)
✔ challenge 1: analytics aggregation returns revenue, monthly volume, and average ratings (52.1604ms)
```

## Challenge 2 — Slot Collision and Double-Booking Prevention

**Endpoints:** `POST /api/appointments`, `POST/GET/PATCH/DELETE /api/slots`  
**Access:** Appointments require `USER`; slot management requires `OPERATOR`.  
**Implementation:** `src/modules/appointments/appointment.service.ts`, `src/modules/slots/slot.service.ts`, `src/models/booking-lock.model.ts`.

Booking safeguards:

- Rejects invalid, missing, past, or non-available slots.
- Derives doctor identity, date, time, fee, and department from the persisted slot/profile, never from the client payload.
- Rejects active appointments for the same doctor when `startTime < requestedEndTime` and `endTime > requestedStartTime`.
- Serializes bookings per `doctorId + date` using a token-protected `bookingLocks` document, then re-reads the slot and conflict set inside the lock.
- Uses an atomic slot reservation (`AVAILABLE → BOOKED`) with a MongoDB transaction when a replica set is available and a compensating fallback on standalone MongoDB.
- Unique partial indexes protect duplicate active appointments on the same slot.

### Test cases

1. Create two adjacent slots through `POST /api/slots`.
2. Directly mutate the second slot to overlap the first, simulating an imported/legacy record that bypassed operator form validation.
3. Fire two concurrent `POST /api/appointments` calls for the same slot.
4. Assert exactly one `201` and one `409`, and exactly one appointment document for that slot.
5. Assert the created appointment's `doctorId` matches the slot doctor, not a spoofed `doctorId` sent in the request body.
6. Attempt to book the overlapping slot and assert `409` with no appointment created.
7. Submit an invalid slot ID and assert `400`.

### Evidence

```text
[POST] /api/slots -> 201 (7ms)
[POST] /api/slots -> 201 (5ms)
[POST] /api/appointments -> 201 (14ms)
[POST] /api/appointments -> 409 (2019ms)
[POST] /api/appointments -> 409 (6ms)
[POST] /api/appointments -> 400 (2ms)
✔ challenge 2: concurrent booking and overlapping time ranges are rejected atomically (2116.6705ms)
```

The losing concurrent request is rejected after the doctor/date lock wait (about 2 seconds in the test), then the persistent conflict check rejects the overlapping slot immediately.

## Challenge 3 — Role-Based JWT Middleware

**Protected route families:**

- `/api/analytics/operator` — `OPERATOR`
- `/api/appointments` and `/api/appointments/me[...]` — `USER`
- `/api/slots` and `/api/v1/operator/slots` — `OPERATOR`
- `/api/admin/*` — `ADMIN`

**Implementation:** `src/middlewares/auth.middleware.ts`, `src/config/auth.ts`, route-level `requireAuth` + `requireRole(...)` guards.

Verification flow:

1. Extract `Authorization: Bearer <jwt>`.
2. Verify the Better Auth JWT against `${BETTER_AUTH_BASE_URL}/api/auth/jwks` with `jose`.
3. Hydrate current role/active status from the Better Auth `user` collection.
4. Return `401` for missing, invalid, or expired tokens and `403` for wrong role or inactive accounts.

### Test cases

For each protected route:

1. Request without a token → `401`.
2. Request with an invalid token → `401`.
3. Request with a valid token for a different role → `403`.
4. Request with the allowed role → `200`.

Additional routes checked: `/api/admin/overview` and `/api/admin/transactions`.

### Evidence

```text
[GET] /api/analytics/operator -> 401 / 401 / 403 / 200
[GET] /api/appointments/me -> 401 / 401 / 403 / 200
[GET] /api/slots -> 401 / 401 / 403 / 200
[GET] /api/admin/overview -> 401 / 401 / 403 / 200
[GET] /api/admin/transactions -> 401 / 401 / 403 / 200
✔ challenge 3: JWT role middleware returns 401/403 on protected route families (517.4906ms)
```

## Challenge 4 — Compound Query, Pagination, and Filtering

**Endpoint:** `GET /api/doctors/search` (also `GET /api/v1/doctors/search`)  
**Access:** Public  
**Implementation:** `src/modules/public/public-doctors.controller.ts`

Supported query parameters:

| Parameter | Behavior |
|---|---|
| `name` | Case-insensitive doctor name regex, escaped for safe literal matching |
| `department` | Department ID, slug, or name match |
| `city` | Case-insensitive escaped location regex |
| `minFee`, `maxFee` | Inclusive consultation-fee range; validated as non-negative and ordered |
| `sort` | `recommended`, `fee-asc`, `fee-desc`, `rating-desc`, `experience-desc`, `name-asc` |
| `page`, `limit` | Server-side `.skip()` and `.limit()`; `limit` max `50` |

Only approved, active, verified-badge doctors are returned. Response includes `meta.page`, `meta.limit`, `meta.total`, and `meta.totalPages`.

### Test cases

1. Seed five approved doctors across Cardiology and Neurology with different cities, fees, experience, and ratings.
2. Query `department=cardiology&city=Dhaka&minFee=700&maxFee=1300&sort=fee-asc&page=1&limit=1`.
3. Assert `total=2`, `totalPages=2`, and the first doctor is the lower-fee match.
4. Request page 2 and assert the second doctor is returned.
5. Query `sort=fee-desc` and `sort=rating-desc` and assert the returned arrays are sorted.
6. Assert `maxFee < minFee` and negative `minFee` produce `400`.

### Evidence

```text
[GET] /api/doctors/search?department=cardiology&city=Dhaka&minFee=700&maxFee=1300&sort=fee-asc&page=1&limit=1 -> 200 (4ms)
[GET] /api/doctors/search?department=cardiology&city=Dhaka&minFee=700&maxFee=1300&sort=fee-asc&page=2&limit=1 -> 200 (3ms)
[GET] /api/doctors/search?sort=fee-desc&limit=10 -> 200 (2ms)
[GET] /api/doctors/search?sort=rating-desc&limit=10 -> 200 (2ms)
[GET] /api/doctors/search?minFee=2000&maxFee=1000 -> 400 (0ms)
[GET] /api/doctors/search?minFee=-5 -> 400 (0ms)
✔ challenge 4: doctor search applies compound filters, sorting, and server-side pagination (87.195ms)
```

## Verification Commands and Results

Run from `C:\Programming Hero Batch 14\caresync-workspace-server`:

```bash
npm run check
npm run build
npm test
npm run test:challenges
```

Observed on 2026-12-21:

```text
> npm run check
> npm run typecheck && npm run lint
> tsc -p tsconfig.json --noEmit
> eslint .
(exit 0)

> npm run build
> tsc -p tsconfig.build.json
(exit 0)

> npm test
ℹ tests 8   ℹ pass 8   ℹ fail 0    (database)
ℹ tests 11  ℹ pass 11  ℹ fail 0    (auth)
ℹ tests 28  ℹ pass 28  ℹ fail 0    (workflow)
ℹ tests 4   ℹ pass 4   ℹ fail 0    (technical challenges)

> npm run test:challenges
ℹ tests 4
ℹ pass 4
ℹ fail 0
```

Total automated tests: **51 passed, 0 failed**.

## Remaining Manual Verification

- Real MongoDB Atlas replica-set transaction path: automated tests use standalone `mongodb-memory-server`, so the transaction branch is covered only by code review; the atomic lock + compensation fallback is exercised by tests.
- Real SSLCommerz sandbox checkout remains separately deferred until sandbox credentials and a publicly reachable `SERVER_URL` are available; it is not part of these four challenges.
