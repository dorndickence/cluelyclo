import { getDatabase } from '../client.js';

export interface DailyUsageRow {
  user_id: string;
  usage_date: string;
  ai_requests: number;
  ai_tokens: number;
  cache_hits: number;
  deepgram_seconds: number;
}

export function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export const usageRepo = {
  async getOrCreateToday(userId: string, dateKey = todayDateKey()): Promise<DailyUsageRow> {
    const db = getDatabase();
    await db.execute(
      `INSERT INTO daily_usage (user_id, usage_date, ai_requests, ai_tokens, cache_hits, deepgram_seconds)
       VALUES (?, ?, 0, 0, 0, 0)
       ON CONFLICT (user_id, usage_date) DO NOTHING`,
      [userId, dateKey]
    );

    const row = await db.queryOne<DailyUsageRow>(
      'SELECT * FROM daily_usage WHERE user_id = ? AND usage_date = ?',
      [userId, dateKey]
    );

    return {
      user_id: userId,
      usage_date: dateKey,
      ai_requests: Number(row?.ai_requests ?? 0),
      ai_tokens: Number(row?.ai_tokens ?? 0),
      cache_hits: Number(row?.cache_hits ?? 0),
      deepgram_seconds: Number(row?.deepgram_seconds ?? 0),
    };
  },

  async incrementAiUsage(
    userId: string,
    tokens: number,
    cached: boolean,
    dateKey = todayDateKey()
  ): Promise<void> {
    await this.getOrCreateToday(userId, dateKey);
    const db = getDatabase();
    if (cached) {
      await db.execute(
        'UPDATE daily_usage SET cache_hits = cache_hits + 1 WHERE user_id = ? AND usage_date = ?',
        [userId, dateKey]
      );
    } else {
      await db.execute(
        `UPDATE daily_usage
         SET ai_requests = ai_requests + 1, ai_tokens = ai_tokens + ?
         WHERE user_id = ? AND usage_date = ?`,
        [Math.max(0, Math.round(tokens)), userId, dateKey]
      );
    }
  },

  async incrementDeepgramSeconds(
    userId: string,
    seconds: number,
    dateKey = todayDateKey()
  ): Promise<void> {
    await this.getOrCreateToday(userId, dateKey);
    const db = getDatabase();
    await db.execute(
      'UPDATE daily_usage SET deepgram_seconds = deepgram_seconds + ? WHERE user_id = ? AND usage_date = ?',
      [Math.max(0, seconds), userId, dateKey]
    );
  },
};
