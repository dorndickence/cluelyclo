export type UserRole = 'admin' | 'tester';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  disabled?: boolean;
  createdAt: string;
}

export interface AdminUserSummary {
  user: PublicUser;
  planId: BillingPlanId;
  subscriptionStatus: SubscriptionStatus;
  dailyAiRequests: number;
  dailyAiTokens: number;
  dailyDeepgramSeconds: number;
  sessionCount: number;
}

export interface AdminSessionSummary extends InterviewSession {
  ownerEmail: string;
  ownerName: string;
}

export type SessionStatus = 'active' | 'ended';

export interface InterviewSession {
  id: string;
  userId: string;
  title: string;
  candidateLabel: string;
  systemContext: string;
  status: SessionStatus;
  anticheatNotes: string;
  detectedByAnticheat: boolean | null;
  startedAt: string;
  endedAt: string | null;
}

export type AudioChannel = 'mic' | 'system';

export interface TranscriptEntry {
  id: string;
  sessionId: string;
  channel: AudioChannel;
  speaker: 'candidate' | 'interviewer';
  text: string;
  isFinal: boolean;
  confidence: number;
  createdAt: string;
}

export type TelemetryEventType =
  | 'overlay_shown'
  | 'overlay_hidden'
  | 'content_protection_toggled'
  | 'click_through_toggled'
  | 'audio_capture_started'
  | 'audio_capture_stopped'
  | 'screenshot_captured'
  | 'ai_query_started'
  | 'ai_query_completed'
  | 'ai_query_cached'
  | 'ai_query_rate_limited'
  | 'anticheat_flag_observed'
  | 'session_started'
  | 'session_ended';

export interface TelemetryEvent {
  id: string;
  sessionId: string;
  userId: string;
  eventType: TelemetryEventType;
  metadata: Record<string, unknown>;
  latencyMs: number | null;
  createdAt: string;
}

export type AiQueryMode = 'quick_answer' | 'explain_code' | 'follow_up' | 'custom';

export interface QuotaStatus {
  rpmUsed: number;
  rpmLimit: number;
  tpmUsed: number;
  tpmLimit: number;
  dailyRequestsUsed: number;
  dailyRequestsLimit: number;
  dailyTokensUsed: number;
  dailyTokensLimit: number;
  deepgramSecondsToday: number;
  deepgramSecondsLimit: number;
  cacheHitsToday: number;
  cooldownRemainingMs: number;
  activeModel: string;
}

export interface SessionSummaryMetrics {
  session: InterviewSession;
  transcriptCount: number;
  telemetryCount: number;
  aiQueriesCount: number;
  cacheHitsCount: number;
  screenshotsCount: number;
  rateLimitedCount: number;
  totalTokensUsed: number;
}

export type BillingPlanId = 'free' | 'pro' | 'enterprise';

export interface BillingPlan {
  id: BillingPlanId;
  name: string;
  description: string;
  monthlyPriceMinor: number;
  currency: string;
  rpmLimit: number;
  tpmLimit: number;
  dailyRequestsLimit: number;
  dailyTokensLimit: number;
  deepgramDailySecondsLimit: number;
}

export type SubscriptionStatus = 'free' | 'active' | 'cancelled' | 'past_due';

export interface SubscriptionRecord {
  id: string;
  userId: string;
  planId: BillingPlanId;
  status: SubscriptionStatus;
  paystackCustomerCode: string | null;
  paystackSubscriptionCode: string | null;
  paystackReference: string | null;
  currentPeriodEnd: string | null;
  updatedAt: string;
}

