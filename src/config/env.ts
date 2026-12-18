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

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().max(65_535).default(4000),
  CLIENT_URL: z.url().default("http://localhost:3000"),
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
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = z.prettifyError(parsed.error);
  throw new Error(`Invalid environment variables:\n${issues}`);
}

export const env = parsed.data;
export type Env = typeof env;
