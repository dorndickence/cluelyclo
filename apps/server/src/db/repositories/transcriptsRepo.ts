import crypto from 'node:crypto';
import type { AudioChannel, TranscriptEntry } from '@cluelyclo/shared';
import { getDatabase } from '../client.js';

interface TranscriptRow {
  id: string;
  session_id: string;
  channel: AudioChannel;
  speaker: 'candidate' | 'interviewer';
  text: string;
  is_final: number;
  confidence: number;
  created_at: string;
}

function mapTranscript(row: TranscriptRow): TranscriptEntry {
  return {
    id: row.id,
    sessionId: row.session_id,
    channel: row.channel,
    speaker: row.speaker,
    text: row.text,
    isFinal: Boolean(row.is_final),
    confidence: Number(row.confidence),
    createdAt: row.created_at,
  };
}

export const transcriptsRepo = {
  async insert(params: {
    sessionId: string;
    channel: AudioChannel;
    speaker: 'candidate' | 'interviewer';
    text: string;
    isFinal: boolean;
    confidence: number;
  }): Promise<TranscriptEntry> {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await db.execute(
      `INSERT INTO transcripts (id, session_id, channel, speaker, text, is_final, confidence, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.sessionId,
        params.channel,
        params.speaker,
        params.text,
        params.isFinal ? 1 : 0,
        params.confidence,
        createdAt,
      ]
    );

    return {
      id,
      sessionId: params.sessionId,
      channel: params.channel,
      speaker: params.speaker,
      text: params.text,
      isFinal: params.isFinal,
      confidence: params.confidence,
      createdAt,
    };
  },

  async listBySession(sessionId: string, limit = 200): Promise<TranscriptEntry[]> {
    const db = getDatabase();
    const rows = await db.queryAll<TranscriptRow>(
      'SELECT * FROM transcripts WHERE session_id = ? ORDER BY created_at ASC LIMIT ?',
      [sessionId, limit]
    );
    return rows.map(mapTranscript);
  },

  async listRecentForPrompt(sessionId: string, limit = 18): Promise<TranscriptEntry[]> {
    const db = getDatabase();
    const rows = await db.queryAll<TranscriptRow>(
      `SELECT * FROM (
         SELECT * FROM transcripts WHERE session_id = ? AND is_final = 1 ORDER BY created_at DESC LIMIT ?
       ) AS recent ORDER BY created_at ASC`,
      [sessionId, limit]
    );
    return rows.map(mapTranscript);
  },
};
