'use client';

import Link from 'next/link';
import type { InterviewSession } from '@cluelyclo/shared';
import { ArrowRight } from 'lucide-react';

interface SessionListProps {
  sessions: InterviewSession[];
}

function renderAnticheatBadge(detected: boolean | null) {
  if (detected === true) return <span className="pill pill-red">Detected by Anti-Cheat</span>;
  if (detected === false) return <span className="pill pill-green">Evaded / Undetected</span>;
  return <span className="pill pill-amber">Pending Evaluation</span>;
}

export function SessionList({ sessions }: SessionListProps) {
  if (sessions.length === 0) {
    return (
      <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>
        No benchmark sessions yet. Create one above or start one from the Windows overlay.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {sessions.map((s) => (
        <Link
          key={s.id}
          href={`/sessions/${s.id}`}
          className="card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{s.title}</span>
              <span className={`pill ${s.status === 'active' ? 'pill-blue' : 'pill-amber'}`}>
                {s.status}
              </span>
              {renderAnticheatBadge(s.detectedByAnticheat)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Candidate: {s.candidateLabel} · Started {new Date(s.startedAt).toLocaleString()}
            </div>
          </div>

          <span className="btn">
            Inspect Logs <ArrowRight size={14} />
          </span>
        </Link>
      ))}
    </div>
  );
}
