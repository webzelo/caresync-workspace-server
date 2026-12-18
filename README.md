# CareSync Server

Express.js API for CareSync, a role-based telehealth and specialist care booking platform.

## Current Stage

Repository foundation only. Authentication, database models, and business features are intentionally not implemented yet.

## Stack

- Node.js
- Express.js 5
- TypeScript strict mode with ESM modules
- ESLint
- Zod environment validation

## Getting Started

```bash
npm install
cp .env.example .env
npm run dev
```

The server starts at `http://localhost:4000` by default.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start with TypeScript watch mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript checks |
| `npm run check` | Run typecheck and lint together |

## Environment

Copy `.env.example` to `.env`:

```dotenv
NODE_ENV=development
PORT=4000
CLIENT_URL=http://localhost:3000
```

Never commit `.env` or files containing secrets.

## Health Check

```http
GET /api/health
```

Example response:

```json
{
  "success": true,
  "message": "CareSync server is healthy",
  "data": {
    "status": "ok",
    "uptimeSeconds": 12,
    "timestamp": "2026-12-18T12:00:00.000Z"
  }
}
```

## Source Structure

```text
src/
  app.ts              Express app factory
  server.ts           HTTP server entry point
  config/             Environment and integration configuration
  modules/            Feature modules (routes/controllers/services)
  middlewares/        Shared middleware
  utils/              Shared utilities
  types/              Shared TypeScript types
```
# caresync-workspace-server
