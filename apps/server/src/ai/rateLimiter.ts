import type { QuotaStatus } from '@cluelyclo/shared';
import { config } from '../config.js';
import { usageRepo } from '../db/repositories/usageRepo.js';
import { subscriptionsRepo } from '../db/repositories/subscriptionsRepo.js';
import { getPlanById } from '../billing/plans.js';

export interface RateLimitConfig {
  rpmLimit: number;
  tpmLimit: number;
  dailyRequestsLimit: number;
  dailyTokensLimit: number;
  cooldownMs: number;
  deepgramDailySecondsLimit: number;
  activeModel: string;
}

interface WindowEntry {
  ts: number;
  tokens: number;
}

export type RateLimitCheckResult =
  | { allowed: true }
  | { allowed: false; code: 'RATE_LIMITED' | 'QUOTA_EXCEEDED'; reason: string; retryAfterMs: number };

const WINDOW_MS = 60_000;

/**
 * Protects Gemini & Deepgram from rapid hotkey spam and quota exhaustion.
 * Dynamically resolves per-user tier limits from active Paystack subscriptions.
 */
export class AiRateLimiter {
  private readonly windows = new Map<string, WindowEntry[]>();
  private readonly lastQueryAt = new Map<string, number>();
  private readonly baseCfg: RateLimitConfig;
  private readonly overrideLimits: boolean;

  constructor(customConfig?: Partial<RateLimitConfig>) {
    this.overrideLimits = Boolean(customConfig);
    this.baseCfg = {
      rpmLimit: customConfig?.rpmLimit ?? config.aiRpmLimit,
      tpmLimit: customConfig?.tpmLimit ?? config.aiTpmLimit,
      dailyRequestsLimit: customConfig?.dailyRequestsLimit ?? config.aiDailyRequestsLimit,
      dailyTokensLimit: customConfig?.dailyTokensLimit ?? config.aiDailyTokensLimit,
      cooldownMs: customConfig?.cooldownMs ?? config.aiCooldownMs,
      deepgramDailySecondsLimit:
        customConfig?.deepgramDailySecondsLimit ?? config.deepgramDailySecondsLimit,
      activeModel: customConfig?.activeModel ?? config.geminiFastModel,
    };
  }

  private async resolveLimitsForUser(userId: string): Promise<RateLimitConfig> {
    if (this.overrideLimits) return this.baseCfg;

    const sub = await subscriptionsRepo.getOrCreateForUser(userId);
    if (sub.status !== 'active' || sub.planId === 'free') {
      return this.baseCfg;
    }

    const plan = getPlanById(sub.planId);
    return {
      ...this.baseCfg,
      rpmLimit: plan.rpmLimit,
      tpmLimit: plan.tpmLimit,
      dailyRequestsLimit: plan.dailyRequestsLimit,
      dailyTokensLimit: plan.dailyTokensLimit,
      deepgramDailySecondsLimit: plan.deepgramDailySecondsLimit,
    };
  }

  private pruneWindow(userId: string, now: number): WindowEntry[] {
    const list = this.windows.get(userId) ?? [];
    const cutoff = now - WINDOW_MS;
    const pruned = list.filter((e) => e.ts >= cutoff);
    this.windows.set(userId, pruned);
    return pruned;
  }

  async checkAiRequest(
    userId: string,
    estimatedInputTokens: number,
    now = Date.now()
  ): Promise<RateLimitCheckResult> {
    const limits = await this.resolveLimitsForUser(userId);

    const lastTs = this.lastQueryAt.get(userId) ?? 0;
    const elapsedSinceLast = now - lastTs;
    if (elapsedSinceLast < limits.cooldownMs) {
      const waitMs = limits.cooldownMs - elapsedSinceLast;
      return {
        allowed: false,
        code: 'RATE_LIMITED',
        reason: `Cooldown active. Wait ${Math.ceil(waitMs / 100) / 10}s between AI queries.`,
        retryAfterMs: waitMs,
      };
    }

    const daily = await usageRepo.getOrCreateToday(userId);
    if (daily.ai_requests >= limits.dailyRequestsLimit) {
      return {
        allowed: false,
        code: 'QUOTA_EXCEEDED',
        reason: `Daily AI request cap reached (${daily.ai_requests}/${limits.dailyRequestsLimit}).`,
        retryAfterMs: 60_000,
      };
    }
    if (daily.ai_tokens + estimatedInputTokens > limits.dailyTokensLimit) {
      return {
        allowed: false,
        code: 'QUOTA_EXCEEDED',
        reason: `Daily AI token budget reached (${daily.ai_tokens}/${limits.dailyTokensLimit}).`,
        retryAfterMs: 60_000,
      };
    }

    const entries = this.pruneWindow(userId, now);
    if (entries.length >= limits.rpmLimit) {
      const oldest = entries[0];
      const retryAfterMs = Math.max(500, oldest.ts + WINDOW_MS - now);
      return {
        allowed: false,
        code: 'RATE_LIMITED',
        reason: `RPM limit reached (${entries.length}/${limits.rpmLimit} per minute).`,
        retryAfterMs,
      };
    }

    const windowTokens = entries.reduce((sum, e) => sum + e.tokens, 0);
    if (windowTokens + estimatedInputTokens > limits.tpmLimit) {
      const oldest = entries[0];
      const retryAfterMs = oldest ? Math.max(500, oldest.ts + WINDOW_MS - now) : 5000;
      return {
        allowed: false,
        code: 'RATE_LIMITED',
        reason: `TPM budget reached (${windowTokens}/${limits.tpmLimit} tokens/min).`,
        retryAfterMs,
      };
    }

    return { allowed: true };
  }

  recordReservation(userId: string, estimatedTokens: number, now = Date.now()): void {
    this.lastQueryAt.set(userId, now);
    const entries = this.pruneWindow(userId, now);
    entries.push({ ts: now, tokens: estimatedTokens });
    this.windows.set(userId, entries);
  }

  async recordCompletion(userId: string, actualTokens: number, cached: boolean): Promise<void> {
    await usageRepo.incrementAiUsage(userId, actualTokens, cached);
  }

  async checkDeepgramQuota(userId: string): Promise<RateLimitCheckResult> {
    const limits = await this.resolveLimitsForUser(userId);
    const daily = await usageRepo.getOrCreateToday(userId);
    if (daily.deepgram_seconds >= limits.deepgramDailySecondsLimit) {
      return {
        allowed: false,
        code: 'QUOTA_EXCEEDED',
        reason: `Daily Deepgram audio budget reached (${Math.round(daily.deepgram_seconds)}s / ${limits.deepgramDailySecondsLimit}s).`,
        retryAfterMs: 60_000,
      };
    }
    return { allowed: true };
  }

  async recordDeepgramSeconds(userId: string, seconds: number): Promise<void> {
    await usageRepo.incrementDeepgramSeconds(userId, seconds);
  }

  async getQuotaStatus(userId: string, now = Date.now()): Promise<QuotaStatus> {
    const limits = await this.resolveLimitsForUser(userId);
    const entries = this.pruneWindow(userId, now);
    const daily = await usageRepo.getOrCreateToday(userId);
    const lastTs = this.lastQueryAt.get(userId) ?? 0;
    const cooldownRemainingMs = Math.max(0, limits.cooldownMs - (now - lastTs));

    return {
      rpmUsed: entries.length,
      rpmLimit: limits.rpmLimit,
      tpmUsed: entries.reduce((sum, e) => sum + e.tokens, 0),
      tpmLimit: limits.tpmLimit,
      dailyRequestsUsed: daily.ai_requests,
      dailyRequestsLimit: limits.dailyRequestsLimit,
      dailyTokensUsed: daily.ai_tokens,
      dailyTokensLimit: limits.dailyTokensLimit,
      deepgramSecondsToday: Math.round(daily.deepgram_seconds),
      deepgramSecondsLimit: limits.deepgramDailySecondsLimit,
      cacheHitsToday: daily.cache_hits,
      cooldownRemainingMs,
      activeModel: limits.activeModel,
    };
  }
}

export const rateLimiter = new AiRateLimiter();
