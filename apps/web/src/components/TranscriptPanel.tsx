'use client';

import type { TranscriptEntry } from '@cluelyclo/shared';

interface TranscriptPanelProps {
  transcripts: TranscriptEntry[];
}

export function TranscriptPanel({ transcripts }: TranscriptPanelProps) {
  return (
    <div className="card">
      <h3 style={{ marginTop: 0, marginBottom: 12, fontSize: 15 }}>
        Transcript History ({transcripts.length} lines)
      </h3>

      {transcripts.length === 0 ? (
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>
          No transcript entries recorded in this session yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 440, overflowY: 'auto' }}>
          {transcripts.map((t) => (
            <div
              key={t.id}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#0b1220',
                border: '1px solid var(--border)',
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span className={`pill ${t.speaker === 'interviewer' ? 'pill-blue' : 'pill-green'}`}>
                  {t.speaker.toUpperCase()} ({t.channel})
                </span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {new Date(t.createdAt).toLocaleTimeString()}
                </span>
              </div>
              <div>{t.text}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
