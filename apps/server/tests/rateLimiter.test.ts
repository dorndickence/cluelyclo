import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, closeDatabase, toPostgresPlaceholders } from '../src/db/client.js';
import { runMigrations } from '../src/db/schema.js';
import { usersRepo } from '../src/db/repositories/usersRepo.js';
import { hashPassword } from '../src/auth/password.js';
import { AiRateLimiter } from '../src/ai/rateLimiter.js';
import { AiResponseCache } from '../src/ai/responseCache.js';
import { buildGeminiPrompt } from '../src/ai/contextBuilder.js';

describe('AI RateLimiter, Cache, ContextBuilder & SQL Translator', () => {
  let userId: string;

  beforeEach(async () => {
    const db = await initDatabase({ databasePath: ':memory:' });
    await runMigrations(db);
    const user = await usersRepo.create({
      email: 'tester@example.com',
      name: 'Tester',
      passwordHash: hashPassword('secret123'),
    });
    userId = user.id;
  });

  afterEach(async () => {
    await closeDatabase();
  });

  it('converts SQLite ? placeholders to PostgreSQL $1, $2 while ignoring quoted ?', () => {
    const sql = "SELECT * FROM users WHERE email = ? AND note = 'why?' AND role = ?";
    assert.equal(
      toPostgresPlaceholders(sql),
      "SELECT * FROM users WHERE email = $1 AND note = 'why?' AND role = $2"
    );
  });

  it('enforces cooldown and sliding-window RPM limits', async () => {
    const limiter = new AiRateLimiter({
      rpmLimit: 2,
      tpmLimit: 10_000,
      dailyRequestsLimit: 50,
      dailyTokensLimit: 100_000,
      cooldownMs: 1000,
      deepgramDailySecondsLimit: 3600,
      activeModel: 'gemini-2.5-flash',
    });

    const t0 = 1_000_000;
    assert.equal((await limiter.checkAiRequest(userId, 200, t0)).allowed, true);
    limiter.recordReservation(userId, 200, t0);

    const cooldownRes = await limiter.checkAiRequest(userId, 200, t0 + 300);
    assert.equal(cooldownRes.allowed, false);
    if (!cooldownRes.allowed) {
      assert.equal(cooldownRes.code, 'RATE_LIMITED');
    }

    assert.equal((await limiter.checkAiRequest(userId, 200, t0 + 1500)).allowed, true);
    limiter.recordReservation(userId, 200, t0 + 1500);

    const rpmRes = await limiter.checkAiRequest(userId, 200, t0 + 3500);
    assert.equal(rpmRes.allowed, false);

    assert.equal((await limiter.checkAiRequest(userId, 200, t0 + 62_000)).allowed, true);
  });

  it('enforces daily request cap persisted in DB', async () => {
    const limiter = new AiRateLimiter({
      rpmLimit: 20,
      tpmLimit: 50_000,
      dailyRequestsLimit: 1,
      dailyTokensLimit: 50_000,
      cooldownMs: 0,
      deepgramDailySecondsLimit: 3600,
      activeModel: 'gemini-2.5-flash',
    });

    assert.equal((await limiter.checkAiRequest(userId, 100)).allowed, true);
    await limiter.recordCompletion(userId, 100, false);

    const next = await limiter.checkAiRequest(userId, 100);
    assert.equal(next.allowed, false);
    if (!next.allowed) {
      assert.equal(next.code, 'QUOTA_EXCEEDED');
    }
  });

  it('caches identical prompts with TTL and ignores expired entries', () => {
    const cache = new AiResponseCache(10, 5000);
    const key = AiResponseCache.buildKey({
      userId,
      sessionId: 's1',
      mode: 'quick_answer',
      prompt: 'What is Big O?',
      transcriptDigest: 'line1',
    });

    cache.set(
      key,
      { responseText: 'O(n log n)', model: 'gemini-2.5-flash', estimatedTokens: 20 },
      1000
    );
    assert.equal(cache.get(key, 2000)?.responseText, 'O(n log n)');
    assert.equal(cache.get(key, 7000), null);
  });

  it('trims long transcripts so prompt tokens stay bounded', () => {
    const longTranscripts = Array.from({ length: 40 }, (_, i) => ({
      id: `t-${i}`,
      sessionId: 's1',
      channel: 'system' as const,
      speaker: 'interviewer' as const,
      text: `Question part ${i}: ` + 'x'.repeat(300),
      isFinal: true,
      confidence: 0.99,
      createdAt: new Date(1000 + i).toISOString(),
    }));

    const built = buildGeminiPrompt({
      mode: 'quick_answer',
      userPrompt: '',
      systemContext: 'y'.repeat(8000),
      recentTranscripts: longTranscripts,
      hasScreenshot: false,
    });

    assert.ok(built.userText.length < 6000);
    assert.ok(built.systemInstruction.length < 4000);
    assert.ok(built.userText.includes('Question part 39'));
    assert.ok(built.userText.includes('CURRENT LATEST UTTERANCE (focus here):'));
  });

  it('isolates the very latest interviewer question from older history', () => {
    const built = buildGeminiPrompt({
      mode: 'quick_answer',
      userPrompt: '',
      systemContext: '',
      recentTranscripts: [
        {
          id: '1',
          sessionId: 's1',
          channel: 'system',
          speaker: 'interviewer',
          text: 'Old question: What is REST?',
          isFinal: true,
          confidence: 1,
          createdAt: '2026-01-01T00:00:01Z',
        },
        {
          id: '2',
          sessionId: 's1',
          channel: 'mic',
          speaker: 'candidate',
          text: 'REST uses HTTP verbs.',
          isFinal: true,
          confidence: 1,
          createdAt: '2026-01-01T00:00:02Z',
        },
        {
          id: '3',
          sessionId: 's1',
          channel: 'system',
          speaker: 'interviewer',
          text: 'Current question: How does Raft leader election work?',
          isFinal: false,
          confidence: 0.95,
          createdAt: '2026-01-01T00:00:03Z',
        },
      ],
      hasScreenshot: false,
    });

    const currentSection = built.userText.split('CURRENT LATEST UTTERANCE (focus here):')[1] || '';
    assert.ok(currentSection.includes('How does Raft leader election work?'));
    assert.ok(!currentSection.includes('What is REST?'));
  });
});
