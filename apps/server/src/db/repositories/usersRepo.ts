import crypto from 'node:crypto';
import type {
  AdminUserSummary,
  BillingPlanId,
  PublicUser,
  SubscriptionStatus,
  UserRole,
} from '@cluelyclo/shared';
import { getDatabase } from '../client.js';
import { todayDateKey } from './usageRepo.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  disabled: number;
  created_at: string;
}

interface AdminUserJoinRow extends UserRow {
  plan_id: BillingPlanId | null;
  sub_status: SubscriptionStatus | null;
  ai_requests: number | string | null;
  ai_tokens: number | string | null;
  deepgram_seconds: number | string | null;
  session_count: number | string | null;
}

function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    disabled: Boolean(row.disabled),
    createdAt: row.created_at,
  };
}

export const usersRepo = {
  async findByEmail(email: string): Promise<(UserRow & { publicUser: PublicUser }) | null> {
    const db = getDatabase();
    const row = await db.queryOne<UserRow>(
      'SELECT id, email, name, password_hash, role, disabled, created_at FROM users WHERE email = ?',
      [email.toLowerCase()]
    );
    if (!row) return null;
    return { ...row, publicUser: toPublicUser(row) };
  },

  async findById(id: string): Promise<PublicUser | null> {
    const db = getDatabase();
    const row = await db.queryOne<UserRow>(
      'SELECT id, email, name, password_hash, role, disabled, created_at FROM users WHERE id = ?',
      [id]
    );
    return row ? toPublicUser(row) : null;
  },

  async create(params: {
    email: string;
    name: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<PublicUser> {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const role = params.role ?? 'tester';
    const email = params.email.toLowerCase();

    await db.execute(
      'INSERT INTO users (id, email, name, password_hash, role, disabled, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      [id, email, params.name, params.passwordHash, role, createdAt]
    );

    return { id, email, name: params.name, role, disabled: false, createdAt };
  },

  async count(): Promise<number> {
    const db = getDatabase();
    const row = await db.queryOne<{ count: number | string }>('SELECT COUNT(*) as count FROM users');
    return Number(row?.count ?? 0);
  },

  async listAllWithUsage(dateKey = todayDateKey()): Promise<AdminUserSummary[]> {
    const db = getDatabase();
    const rows = await db.queryAll<AdminUserJoinRow>(
      `SELECT
         u.id, u.email, u.name, u.password_hash, u.role, u.disabled, u.created_at,
         s.plan_id, s.status AS sub_status,
         d.ai_requests, d.ai_tokens, d.deepgram_seconds,
         (SELECT COUNT(*) FROM sessions sess WHERE sess.user_id = u.id) AS session_count
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       LEFT JOIN daily_usage d ON d.user_id = u.id AND d.usage_date = ?
       ORDER BY u.created_at DESC`,
      [dateKey]
    );

    return rows.map((r) => ({
      user: toPublicUser(r),
      planId: r.plan_id ?? 'free',
      subscriptionStatus: r.sub_status ?? 'free',
      dailyAiRequests: Number(r.ai_requests ?? 0),
      dailyAiTokens: Number(r.ai_tokens ?? 0),
      dailyDeepgramSeconds: Math.round(Number(r.deepgram_seconds ?? 0)),
      sessionCount: Number(r.session_count ?? 0),
    }));
  },

  async updateRoleAndStatus(
    id: string,
    patch: { role?: UserRole; disabled?: boolean }
  ): Promise<PublicUser | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    const nextRole = patch.role ?? existing.role;
    const nextDisabled = patch.disabled ?? Boolean(existing.disabled);
    const db = getDatabase();

    await db.execute('UPDATE users SET role = ?, disabled = ? WHERE id = ?', [
      nextRole,
      nextDisabled ? 1 : 0,
      id,
    ]);

    return this.findById(id);
  },

  async deleteById(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    const db = getDatabase();
    await db.execute('DELETE FROM users WHERE id = ?', [id]);
    return true;
  },
};
