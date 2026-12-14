import dotenv from "dotenv";
dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    // Fail fast in production, warn in development so the app can still boot
    // for local exploration without every credential configured.
    if (process.env.NODE_ENV === "production") {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    console.warn(`[env] Missing ${name} — using empty string (dev only)`);
    return "";
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: parseInt(process.env.PORT ?? "4000", 10),

  databaseUrl: required("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/wifi_billing"),

  jwt: {
    accessSecret: required("JWT_ACCESS_SECRET", "dev_access_secret_change_me"),
    refreshSecret: required("JWT_REFRESH_SECRET", "dev_refresh_secret_change_me"),
    accessTtl: process.env.JWT_ACCESS_TTL ?? "15m",
    refreshTtl: process.env.JWT_REFRESH_TTL ?? "30d",
  },

  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:3000").split(","),

  mpesa: {
    env: process.env.MPESA_ENV ?? "sandbox",
    baseUrl:
      process.env.MPESA_ENV === "production"
        ? "https://api.safaricom.co.ke"
        : "https://sandbox.safaricom.co.ke",
    consumerKey: process.env.MPESA_CONSUMER_KEY ?? "",
    consumerSecret: process.env.MPESA_CONSUMER_SECRET ?? "",
    shortCode: process.env.MPESA_SHORTCODE ?? "",
    passkey: process.env.MPESA_PASSKEY ?? "",
    callbackUrl: process.env.MPESA_CALLBACK_URL ?? "http://localhost:4000/api/payments/mpesa/callback",
    initiatorName: process.env.MPESA_INITIATOR_NAME ?? "",
    initiatorPasswordEnc: process.env.MPESA_INITIATOR_PASSWORD ?? "",
  },

  sms: {
    provider: process.env.SMS_PROVIDER ?? "africastalking",
    apiKey: process.env.SMS_API_KEY ?? "",
    username: process.env.SMS_USERNAME ?? "",
    senderId: process.env.SMS_SENDER_ID ?? "",
  },

  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",

  encryptionKey: required("ENCRYPTION_KEY", "dev_32_byte_encryption_key_change"),
};

if (env.nodeEnv === "production") {
  for (const name of ["DATABASE_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "ENCRYPTION_KEY"]) {
    const value = process.env[name];
    if (!value || (name !== "DATABASE_URL" && (value.length < 32 || value.startsWith("dev_") || value.startsWith("change_me")))) {
      throw new Error(`Production requires a strong explicit ${name}`);
    }
  }
  if (env.jwt.accessSecret === env.jwt.refreshSecret) throw new Error("Access and refresh secrets must differ");
}

if (process.env.ROUTER_SIMULATOR === "true" &&
    (env.nodeEnv === "production" || process.env.PAYSTACK_MODE === "live" ||
     process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_live_") || env.mpesa.env === "production")) {
  throw new Error("Router simulator is restricted to test payments and non-production mode");
}
