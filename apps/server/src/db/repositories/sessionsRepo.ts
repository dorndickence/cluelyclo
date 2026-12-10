import crypto from 'node:crypto';
import type { AdminSessionSummary, InterviewSession, SessionStatus } from '@cluelyclo/shared';
import { getDatabase } from '../client.js';

interface SessionRow {
  id: string;
  user_id: string;
  title: string;
  candidate_label: string;
  system_context: string;
  status: SessionStatus;
  anticheat_notes: string;
  detected_by_anticheat: number | null;
  started_at: string;
  ended_at: string | null;
}

function mapSession(row: SessionRow): InterviewSession {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    candidateLabel: row.candidate_label,
    systemContext: row.system_context,
    status: row.status,
    anticheatNotes: row.anticheat_notes,
    detectedByAnticheat:
      row.detected_by_anticheat === null ? null : Boolean(row.detected_by_anticheat),
    startedAt: row.started_at,
    endedAt: row.ended_at,
  };
}

export const sessionsRepo = {
  async create(params: {
    userId: string;
    title: string;
    candidateLabel: string;
    systemContext: string;
  }): Promise<InterviewSession> {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const startedAt = new Date().toISOString();

    await db.execute(
      `INSERT INTO sessions
       (id, user_id, title, candidate_label, system_context, status, anticheat_notes, detected_by_anticheat, started_at, ended_at)
       VALUES (?, ?, ?, ?, ?, 'active', '', NULL, ?, NULL)`,
      [id, params.userId, params.title, params.candidateLabel, params.systemContext, startedAt]
    );

    return {
      id,
      userId: params.userId,
      title: params.title,
      candidateLabel: params.candidateLabel,
      systemContext: params.systemContext,
      status: 'active',
      anticheatNotes: '',
      detectedByAnticheat: null,
      startedAt,
      endedAt: null,
    };
  },

  async listByUser(userId: string): Promise<InterviewSession[]> {
    const db = getDatabase();
    const rows = await db.queryAll<SessionRow>(
      'SELECT * FROM sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 100',
      [userId]
    );
    return rows.map(mapSession);
  },

  async findByIdForUser(id: string, userId: string): Promise<InterviewSession | null> {
    const db = getDatabase();
    const row = await db.queryOne<SessionRow>(
      'SELECT * FROM sessions WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    return row ? mapSession(row) : null;
  },

  async findByIdAny(id: string): Promise<InterviewSession | null> {
    const db = getDatabase();
    const row = await db.queryOne<SessionRow>('SELECT * FROM sessions WHERE id = ?', [id]);
    return row ? mapSession(row) : null;
  },

  async listAllWithOwners(): Promise<AdminSessionSummary[]> {
    const db = getDatabase();
    const rows = await db.queryAll<
      SessionRow & { owner_email: string; owner_name: string }
    >(
      `SELECT s.*, u.email AS owner_email, u.name AS owner_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       ORDER BY s.started_at DESC
       LIMIT 200`
    );
    return rows.map((r) => ({
      ...mapSession(r),
      ownerEmail: r.owner_email,
      ownerName: r.owner_name,
    }));
  },

  async update(
    id: string,
    userId: string,
    patch: {
      title?: string;
      systemContext?: string;
      anticheatNotes?: string;
      detectedByAnticheat?: boolean | null;
      status?: SessionStatus;
    }
  ): Promise<InterviewSession | null> {
    const existing = await this.findByIdForUser(id, userId);
    if (!existing) return null;

    const nextStatus = patch.status ?? existing.status;
    const endedAt =
      nextStatus === 'ended' && !existing.endedAt
        ? new Date().toISOString()
        : nextStatus === 'active'
          ? null
          : existing.endedAt;

    const detected =
      patch.detectedByAnticheat === undefined
        ? existing.detectedByAnticheat
        : patch.detectedByAnticheat;

    const db = getDatabase();
    await db.execute(
      `UPDATE sessions
       SET title = ?, system_context = ?, anticheat_notes = ?, detected_by_anticheat = ?, status = ?, ended_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        patch.title ?? existing.title,
        patch.systemContext ?? existing.systemContext,
        patch.anticheatNotes ?? existing.anticheatNotes,
        detected === null ? null : detected ? 1 : 0,
        nextStatus,
        endedAt,
        id,
        userId,
      ]
    );

    return this.findByIdForUser(id, userId);
  },
};
