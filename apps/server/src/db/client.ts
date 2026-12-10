import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Pool } from 'pg';

export type DbDriver = 'sqlite' | 'postgres';

export interface DbClient {
  driver: DbDriver;
  queryAll<T>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<void>;
  execBatch(sql: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Converts `?` positional placeholders (SQLite style) into `$1, $2, ...` (PostgreSQL style).
 */
export function toPostgresPlaceholders(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createSqliteClient(dbPath: string): DbClient {
  let db: DatabaseSync;
  if (dbPath !== ':memory:') {
    const resolved = path.resolve(process.cwd(), dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    db = new DatabaseSync(resolved);
  } else {
    db = new DatabaseSync(':memory:');
  }

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  return {
    driver: 'sqlite',
    async queryAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      return db.prepare(sql).all(...(params as SQLInputValue[])) as unknown as T[];
    },
    async queryOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const row = db.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      db.prepare(sql).run(...(params as SQLInputValue[]));
    },
    async execBatch(sql: string): Promise<void> {
      db.exec(sql);
    },
    async close(): Promise<void> {
      db.close();
    },
  };
}

function createPostgresClient(connectionString: string, useSsl: boolean): DbClient {
  const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 15_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5_000,
  });

  pool.on('error', (err) => {
    console.error('[pg-pool] idle client error:', err.message);
  });

  return {
    driver: 'postgres',
    async queryAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await pool.query(toPostgresPlaceholders(sql), params);
      return res.rows as T[];
    },
    async queryOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const res = await pool.query(toPostgresPlaceholders(sql), params);
      return (res.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      await pool.query(toPostgresPlaceholders(sql), params);
    },
    async execBatch(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

let activeClient: DbClient | null = null;

export interface InitDatabaseOptions {
  databasePath?: string;
  databaseUrl?: string;
  dbSsl?: boolean;
}

/**
 * Initializes either PostgreSQL (when `databaseUrl` is postgres://...) or local SQLite.
 */
export async function initDatabase(options: InitDatabaseOptions = {}): Promise<DbClient> {
  if (activeClient) return activeClient;

  const dbUrl = (options.databaseUrl ?? '').trim();
  if (/^postgres(ql)?:\/\//i.test(dbUrl)) {
    const client = createPostgresClient(dbUrl, Boolean(options.dbSsl));
    // Verify connection (with one retry in case serverless Postgres is waking up)
    try {
      await client.queryOne('SELECT 1 AS ok');
    } catch {
      await new Promise((r) => setTimeout(r, 1500));
      await client.queryOne('SELECT 1 AS ok');
    }
    activeClient = client;
    return activeClient;
  }

  activeClient = createSqliteClient(options.databasePath ?? './data/cluelyclo.db');
  return activeClient;
}

export function getDatabase(): DbClient {
  if (!activeClient) {
    throw new Error('Database has not been initialized. Call initDatabase() first.');
  }
  return activeClient;
}

export async function closeDatabase(): Promise<void> {
  if (activeClient) {
    await activeClient.close();
    activeClient = null;
  }
}
