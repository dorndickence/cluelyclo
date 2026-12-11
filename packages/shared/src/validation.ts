import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(6).max(128),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const requestEmailOtpSchema = z.object({
  email: z.string().email(),
});

export const verifyEmailOtpSchema = z.object({
  email: z.string().email(),
  code: z.string().trim().regex(/^\d{6}$/, 'Code must be a 6-digit number'),
  name: z.string().min(2).max(80).optional(),
});

export const createSessionSchema = z.object({
  title: z.string().min(1).max(120),
  candidateLabel: z.string().max(120).optional().default('Test Candidate'),
  systemContext: z.string().max(12000).optional().default(''),
});

export const updateSessionSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  systemContext: z.string().max(12000).optional(),
  anticheatNotes: z.string().max(4000).optional(),
  detectedByAnticheat: z.boolean().nullable().optional(),
  status: z.enum(['active', 'ended']).optional(),
});

export const telemetryEventTypeSchema = z.enum([
  'overlay_shown',
  'overlay_hidden',
  'content_protection_toggled',
  'click_through_toggled',
  'audio_capture_started',
  'audio_capture_stopped',
  'screenshot_captured',
  'ai_query_started',
  'ai_query_completed',
  'ai_query_cached',
  'ai_query_rate_limited',
  'anticheat_flag_observed',
  'session_started',
  'session_ended',
]);

export const createTelemetrySchema = z.object({
  sessionId: z.string().min(1),
  eventType: telemetryEventTypeSchema,
  metadata: z.record(z.unknown()).optional().default({}),
  latencyMs: z.number().int().nonnegative().nullable().optional().default(null),
});

export const aiQuerySchema = z.object({
  sessionId: z.string().min(1),
  mode: z.enum(['quick_answer', 'explain_code', 'follow_up', 'custom']).default('quick_answer'),
  prompt: z.string().max(4000).default(''),
  screenshotBase64: z.string().max(6_000_000).optional(),
  preferDeepModel: z.boolean().optional().default(false),
  latestTranscriptLines: z
    .array(
      z.object({
        speaker: z.enum(['candidate', 'interviewer']),
        text: z.string().max(1500),
        isFinal: z.boolean(),
      })
    )
    .max(6)
    .optional(),
});

export const initializePaystackSchema = z.object({
  planId: z.enum(['pro', 'enterprise']),
  callbackUrl: z.string().url().optional(),
});

export const verifyPaystackSchema = z.object({
  reference: z.string().min(4).max(160),
});

export const adminCreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(6).max(128),
  role: z.enum(['admin', 'tester']).default('tester'),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(['admin', 'tester']).optional(),
  disabled: z.boolean().optional(),
  planId: z.enum(['free', 'pro', 'enterprise']).optional(),
  subscriptionStatus: z.enum(['free', 'active', 'cancelled']).optional(),
});
