import crypto from 'node:crypto';
import type { TelemetryEvent, TelemetryEventType } from '@cluelyclo/shared';
import { getDatabase } from '../client.js';

interface TelemetryRow {
  id: string;
  session_id: string;
  user_id: string;
  event_type: TelemetryEventType;
  metadata_json: string;
  latency_ms: number | null;
  created_at: string;
}

function mapTelemetry(row: TelemetryRow): TelemetryEvent {
  let metadata: Record<string, unknown> = {};
  try {
    metadata = JSON.parse(row.metadata_json) as Record<string, unknown>;
  } catch {
    metadata = {};
  }

  return {
    id: row.id,
    sessionId: row.session_id,
    userId: row.user_id,
    eventType: row.event_type,
    metadata,
    latencyMs: row.latency_ms === null ? null : Number(row.latency_ms),
    createdAt: row.created_at,
  };
}

export const telemetryRepo = {
  async record(params: {
    sessionId: string;
    userId: string;
    eventType: TelemetryEventType;
    metadata?: Record<string, unknown>;
    latencyMs?: number | null;
  }): Promise<TelemetryEvent> {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const metadataJson = JSON.stringify(params.metadata ?? {});

    await db.execute(
      `INSERT INTO telemetry_events (id, session_id, user_id, event_type, metadata_json, latency_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.sessionId,
        params.userId,
        params.eventType,
        metadataJson,
        params.latencyMs ?? null,
        createdAt,
      ]
    );

    return {
      id,
      sessionId: params.sessionId,
      userId: params.userId,
      eventType: params.eventType,
      metadata: params.metadata ?? {},
      latencyMs: params.latencyMs ?? null,
      createdAt,
    };
  },

  async listBySession(sessionId: string, limit = 500): Promise<TelemetryEvent[]> {
    const db = getDatabase();
    const rows = await db.queryAll<TelemetryRow>(
      'SELECT * FROM telemetry_events WHERE session_id = ? ORDER BY created_at ASC LIMIT ?',
      [sessionId, limit]
    );
    return rows.map(mapTelemetry);
  },

  async countBySessionGrouped(sessionId: string): Promise<Record<string, number>> {
    const db = getDatabase();
    const rows = await db.queryAll<{ event_type: string; cnt: number | string }>(
      'SELECT event_type, COUNT(*) as cnt FROM telemetry_events WHERE session_id = ? GROUP BY event_type',
      [sessionId]
    );

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.event_type] = Number(row.cnt);
    }
    return counts;
  },
};
