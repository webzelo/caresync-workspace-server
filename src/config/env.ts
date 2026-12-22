import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const booleanFromString = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const optionalMongoUri = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^mongodb(\+srv)?:\/\/.+/, "Must be a MongoDB connection string")
    .optional(),
);

const optionalSecret = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().trim().min(16, "Must be at least 16 characters").optional(),
);

const optionalString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().max(65_535).default(4000),
  CLIENT_URL: z.url().default("http://localhost:3000"),
  SERVER_URL: z.url().optional(),
  BETTER_AUTH_SECRET: optionalSecret,
  BETTER_AUTH_BASE_URL: z.url().optional(),
  BETTER_AUTH_TRUSTED_ORIGINS: optionalString,
  MONGODB_URI: optionalMongoUri,
  MONGODB_DB_NAME: z.string().trim().min(1).default("caresync"),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().positive().max(100).default(10),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(60_000)
    .default(5_000),
  BETTER_AUTH_MONGODB_URI: optionalMongoUri,
  BETTER_AUTH_DB_NAME: z.string().trim().min(1).default("caresync"),
  BETTER_AUTH_USE_TRANSACTIONS: booleanFromString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  JWT_ISSUER: optionalString,
  JWT_AUDIENCE: optionalString,
  IMGBB_API_KEY: optionalString,
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().min(1).optional(),
  ),
  SSLCOMMERZ_STORE_ID: optionalString,
  SSLCOMMERZ_STORE_PASSWORD: optionalString,
  SSLCOMMERZ_IS_SANDBOX: booleanFromString.default(true),
  SSLCOMMERZ_INIT_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
  SSLCOMMERZ_VALIDATION_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = z.prettifyError(parsed.error);
  throw new Error(`Invalid environment variables:\n${issues}`);
}

const envData = parsed.data;
const resolvedSecret =
  envData.BETTER_AUTH_SECRET ??
  (envData.NODE_ENV === "production"
    ? undefined
    : "development-only-better-auth-secret-change-me");

if (!resolvedSecret) {
  throw new Error("BETTER_AUTH_SECRET is required in production");
}

export const env = {
  ...envData,
  BETTER_AUTH_BASE_URL:
    envData.BETTER_AUTH_BASE_URL ?? envData.SERVER_URL ?? `http://localhost:${envData.PORT}`,
  BETTER_AUTH_SECRET: resolvedSecret,
  GEMINI_MODEL:
    envData.GEMINI_MODEL ??
    (typeof process.env.GEMINI_AI_MODEL === "string" && process.env.GEMINI_AI_MODEL.trim()
      ? process.env.GEMINI_AI_MODEL.trim()
      : "gemini-2.0-flash"),
};

export type Env = typeof env;

export function getTrustedOrigins(): string[] {
  const configured = env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const origins = new Set([env.CLIENT_URL, ...(configured ?? [])]);
  return Array.from(origins);
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}
