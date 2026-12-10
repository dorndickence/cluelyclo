import type { DbClient } from './client.js';

/**
 * Standard SQL schema compatible with both SQLite and PostgreSQL.
 */
export async function runMigrations(db: DbClient): Promise<void> {
  await db.execBatch(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'tester',
      disabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      candidate_label TEXT NOT NULL,
      system_context TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      anticheat_notes TEXT NOT NULL DEFAULT '',
      detected_by_anticheat INTEGER,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transcripts (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      speaker TEXT NOT NULL,
      text TEXT NOT NULL,
      is_final INTEGER NOT NULL DEFAULT 1,
      confidence DOUBLE PRECISION NOT NULL DEFAULT 1.0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS telemetry_events (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      latency_ms INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_usage (
      user_id TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      ai_requests INTEGER NOT NULL DEFAULT 0,
      ai_tokens INTEGER NOT NULL DEFAULT 0,
      cache_hits INTEGER NOT NULL DEFAULT 0,
      deepgram_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, usage_date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      plan_id TEXT NOT NULL DEFAULT 'free',
      status TEXT NOT NULL DEFAULT 'free',
      paystack_customer_code TEXT,
      paystack_subscription_code TEXT,
      paystack_reference TEXT,
      current_period_end TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_otps (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transcripts_session ON transcripts(session_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_telemetry_session ON telemetry_events(session_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email, created_at DESC);
  `);

  // Safe migration for pre-existing local SQLite/Postgres databases missing `disabled`
  try {
    await db.execute('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
  } catch {
    // Column already exists
  }
}
