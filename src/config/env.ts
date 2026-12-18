import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().max(65_535).default(4000),
  CLIENT_URL: z.url().default("http://localhost:3000"),
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = z.prettifyError(parsed.error);
  throw new Error(`Invalid environment variables:\n${issues}`);
}

export const env = parsed.data;
export type Env = typeof env;
