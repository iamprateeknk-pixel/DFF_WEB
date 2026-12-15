import { z } from "zod";

export const CommerceEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid PostgreSQL URL"),
  REDIS_URL: z.string().url("REDIS_URL must be a valid Redis URL"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  COOKIE_SECRET: z.string().min(16, "COOKIE_SECRET must be at least 16 characters"),
  STORE_CORS: z.string().min(1),
  ADMIN_CORS: z.string().min(1),
  RAZORPAY_MODE: z.enum(["test", "live"]).default("test"),
  SHIPROCKET_DEFAULT_PICKUP_PIN: z.string().regex(/^[1-9][0-9]{5}$/),
});

export type CommerceEnv = z.infer<typeof CommerceEnvSchema>;

export function validateCommerceEnv(env: Record<string, string | undefined>): CommerceEnv {
  return CommerceEnvSchema.parse(env);
}
