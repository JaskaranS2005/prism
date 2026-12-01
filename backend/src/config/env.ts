import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const httpUrlSchema = z
  .url()
  .refine(
    (value) => value.startsWith("http://") || value.startsWith("https://"),
    "URL must use HTTP or HTTPS."
  );

const postgresUrlSchema = z
  .url()
  .refine(
    (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "Database URL must use PostgreSQL."
  );

const booleanSchema = z.preprocess((value) => {
  if (typeof value === "string") {
    if (value.toLowerCase() === "true") return true;
    if (value.toLowerCase() === "false") return false;
  }

  return value;
}, z.boolean());

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

  PORT: z.coerce.number().int().min(1).max(65535).default(8000),

  DATABASE_URL: postgresUrlSchema,
  DIRECT_DATABASE_URL: postgresUrlSchema.optional(),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),

  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+(s|m|h|d|w|y)$/, "JWT_EXPIRES_IN must use a duration such as 15m or 7d.")
    .default("7d"),

  REFRESH_TOKEN_EXPIRES_IN: z
    .string()
    .regex(/^\d+(s|m|h|d|w|y)$/, "REFRESH_TOKEN_EXPIRES_IN must use a duration such as 30d.")
    .default("30d"),

  CORS_ORIGIN: httpUrlSchema.optional(),

  TRUST_PROXY: booleanSchema.default(false),
});

export const env = envSchema.parse(process.env);
