import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const isPostgresUrl = /^postgres(ql)?:\/\//i.test(databaseUrl);

export const config = {
  port: intEnv('PORT', 4000),
  host: process.env.HOST || '127.0.0.1',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  jwtSecret: process.env.JWT_SECRET || 'cluelyclo-dev-secret-change-in-production-32chars',

  dbDriver: (isPostgresUrl ? 'postgres' : 'sqlite') as 'sqlite' | 'postgres',
  databasePath: process.env.DATABASE_PATH || './data/cluelyclo.db',
  databaseUrl,
  dbSsl:
    (process.env.DB_SSL || 'false').toLowerCase() === 'true' ||
    /supabase\.(co|com)|sslmode=require/i.test(databaseUrl),

  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  supabaseJwtSecret: process.env.SUPABASE_JWT_SECRET || '',
  supabaseEdgeSecret: process.env.SUPABASE_EDGE_SECRET || '',
  supabaseUseEdgeEmail: (process.env.SUPABASE_USE_EDGE_EMAIL || 'false').toLowerCase() === 'true',

  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiFastModel: process.env.GEMINI_FAST_MODEL || 'gemini-2.5-flash',
  geminiDeepModel: process.env.GEMINI_DEEP_MODEL || 'gemini-2.5-pro',
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.0-flash',

  deepgramApiKey: process.env.DEEPGRAM_API_KEY || '',
  deepgramModel: process.env.DEEPGRAM_MODEL || 'nova-3',
  deepgramIdleTimeoutMs: intEnv('DEEPGRAM_IDLE_TIMEOUT_MS', 45_000),

  aiRpmLimit: intEnv('AI_RPM_LIMIT', 12),
  aiTpmLimit: intEnv('AI_TPM_LIMIT', 40_000),
  aiDailyRequestsLimit: intEnv('AI_DAILY_REQUESTS_LIMIT', 300),
  aiDailyTokensLimit: intEnv('AI_DAILY_TOKENS_LIMIT', 500_000),
  aiCooldownMs: intEnv('AI_COOLDOWN_MS', 1500),
  aiCacheTtlMs: intEnv('AI_CACHE_TTL_MS', 180_000),
  deepgramDailySecondsLimit: intEnv('DEEPGRAM_DAILY_SECONDS_LIMIT', 7200),

  paystackSecretKey: process.env.PAYSTACK_SECRET_KEY || '',
  paystackPublicKey: process.env.PAYSTACK_PUBLIC_KEY || '',
  paystackWebhookSecret:
    process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || '',
  paystackCurrency: process.env.PAYSTACK_CURRENCY || 'NGN',
  paystackProPlanCode: process.env.PAYSTACK_PRO_PLAN_CODE || '',
  paystackEnterprisePlanCode: process.env.PAYSTACK_ENTERPRISE_PLAN_CODE || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',

  resendApiKey: process.env.RESEND_API_KEY || '',
  resendFromEmail: process.env.RESEND_FROM_EMAIL || 'CluelyClo <onboarding@resend.dev>',
  otpTtlMinutes: intEnv('OTP_TTL_MINUTES', 10),

  autoSeedDemoUser: (process.env.AUTO_SEED_DEMO_USER || 'true').toLowerCase() === 'true',
} as const;
