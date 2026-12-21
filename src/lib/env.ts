import { z } from "zod";

/**
 * Server-side environment, validated once. Optional integrations are allowed to be absent:
 * the app then runs in a safe development mode for that integration.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(16),
  APP_URL: z.string().url().default("http://localhost:3000"),

  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),

  VIDEO_PROVIDER: z.enum(["local", "mux", "cloudflare", "s3"]).default("local"),
  MUX_TOKEN_ID: z.string().optional(),
  MUX_TOKEN_SECRET: z.string().optional(),
  MUX_WEBHOOK_SECRET: z.string().optional(),
  MUX_SIGNING_KEY_ID: z.string().optional(),
  MUX_SIGNING_PRIVATE_KEY: z.string().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_STREAM_API_TOKEN: z.string().optional(),
  CLOUDFLARE_STREAM_CUSTOMER_CODE: z.string().optional(),
  CLOUDFLARE_STREAM_SIGNING_KEY_ID: z.string().optional(),
  CLOUDFLARE_STREAM_SIGNING_JWK: z.string().optional(),
  CLOUDFLARE_STREAM_WEBHOOK_SECRET: z.string().optional(),

  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PUBLIC_BASE_URL: z.string().optional(),
  VIDEO_CDN_BASE_URL: z.string().optional(),

  PAYMENT_PROVIDER: z.enum(["dev", "razorpay"]).default("dev"),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  GST_PERCENT: z.coerce.number().min(0).max(50).default(0),
  CRON_SECRET: z.string().min(16).optional(),

  EMAIL_PROVIDER: z.enum(["console", "resend"]).default("console"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Gurukul <no-reply@example.com>"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error("Invalid environment configuration: " + JSON.stringify(parsed.error.flatten().fieldErrors));
  }
  const e = parsed.data;
  if (e.NODE_ENV === "production") {
    if (e.PAYMENT_PROVIDER === "dev") throw new Error("PAYMENT_PROVIDER=dev is not allowed in production");
    if (e.VIDEO_PROVIDER === "local") console.warn("[env] VIDEO_PROVIDER=local in production: use mux/cloudflare/s3");
  }
  cached = e;
  return e;
}

export const isGoogleAuthEnabled = () => Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
