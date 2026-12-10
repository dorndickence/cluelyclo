import crypto from 'node:crypto';
import { config } from '../config.js';

interface CacheEntry {
  responseText: string;
  model: string;
  estimatedTokens: number;
  expiresAt: number;
}

/**
 * Short-TTL LRU cache so repeated identical queries (e.g. accidental double hotkey
 * or re-asking the same question before transcript changes) do not consume Gemini quota.
 */
export class AiResponseCache {
  private readonly store = new Map<string, CacheEntry>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = 200, ttlMs = config.aiCacheTtlMs) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  static buildKey(parts: {
    userId: string;
    sessionId: string;
    mode: string;
    prompt: string;
    transcriptDigest: string;
    screenshotBase64?: string;
  }): string {
    const screenshotHash = parts.screenshotBase64
      ? crypto.createHash('sha256').update(parts.screenshotBase64).digest('hex').slice(0, 16)
      : 'no-screen';

    return crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          u: parts.userId,
          s: parts.sessionId,
          m: parts.mode,
          p: parts.prompt.trim().toLowerCase(),
          t: parts.transcriptDigest,
          img: screenshotHash,
        })
      )
      .digest('hex');
  }

  get(key: string, now = Date.now()): CacheEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry;
  }

  set(
    key: string,
    value: Omit<CacheEntry, 'expiresAt'>,
    now = Date.now()
  ): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      ...value,
      expiresAt: now + this.ttlMs,
    });
  }
}

export const responseCache = new AiResponseCache();
