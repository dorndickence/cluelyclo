'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Flag, RefreshCw, Save } from 'lucide-react';
import type {
  InterviewSession,
  PublicUser,
  SessionSummaryMetrics,
  TelemetryEvent,
  TranscriptEntry,
} from '@cluelyclo/shared';
import { getStoredToken, webApi } from '@/lib/api';
import { Navbar } from '@/components/Navbar';
import { TelemetryTimeline } from '@/components/TelemetryTimeline';
import { TranscriptPanel } from '@/components/TranscriptPanel';

export default function SessionDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const sessionId = params.id;

  const [user, setUser] = useState<PublicUser | null>(null);
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [metrics, setMetrics] = useState<SessionSummaryMetrics | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const [anticheatNotes, setAnticheatNotes] = useState('');
  const [detected, setDetected] = useState<string>('null');
  const [systemContext, setSystemContext] = useState('');
  const [saving, setSaving] = useState(false);

  const [demoLine, setDemoLine] = useState('');

  const loadData = useCallback(async () => {
    const res = await webApi.getSessionDetail(sessionId);
    setSession(res.session);
    setMetrics(res.metrics);
    setTelemetry(res.telemetry);
    setTranscripts(res.transcripts);
    setAnticheatNotes(res.session.anticheatNotes);
    setSystemContext(res.session.systemContext);
    setDetected(
      res.session.detectedByAnticheat === null
        ? 'null'
        : res.session.detectedByAnticheat
          ? 'true'
          : 'false'
    );
  }, [sessionId]);

  useEffect(() => {
    if (!getStoredToken()) {
      router.push('/login');
      return;
    }

    void (async () => {
      try {
        const me = await webApi.me();
        setUser(me);
        await loadData();
      } catch {
        router.push('/');
      }
    })();
  }, [loadData, router]);

  async function handleSaveEvaluation(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await webApi.updateSession(sessionId, {
        anticheatNotes,
        systemContext,
        detectedByAnticheat: detected === 'null' ? null : detected === 'true',
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkAnticheatFlag() {
    await webApi.recordTelemetry({
      sessionId,
      eventType: 'anticheat_flag_observed',
      metadata: { markedFrom: 'dashboard', note: 'Tester observed anti-cheat alert' },
    });
    await loadData();
  }

  async function handleAddDemoTranscript(e: FormEvent) {
    e.preventDefault();
    if (!demoLine.trim()) return;
    await webApi.addDemoTranscript(sessionId, demoLine.trim(), 'interviewer');
    setDemoLine('');
    await loadData();
  }

  if (!session || !metrics) {
    return <main className="container">Loading session telemetry...</main>;
  }

  return (
    <>
      <Navbar userEmail={user?.email} userRole={user?.role} />
      <main className="container" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <Link href="/" className="btn">
            <ArrowLeft size={14} />
            All Sessions
          </Link>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={() => void handleMarkAnticheatFlag()}>
              <Flag size={14} color="#f87171" />
              Log Anti-Cheat Flag Now
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await webApi.updateSession(sessionId, {
                  status: session.status === 'active' ? 'ended' : 'active',
                });
                await loadData();
              }}
            >
              {session.status === 'active' ? 'End Session' : 'Reopen Session'}
            </button>
            <button type="button" className="btn" onClick={() => void loadData()}>
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid-4">
          <div className="card">
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>AI Queries</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{metrics.aiQueriesCount}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {metrics.cacheHitsCount} served from cache
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Screenshots Sent</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{metrics.screenshotsCount}</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Rate-Limited Hits</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{metrics.rateLimitedCount}</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Est. Tokens Used</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
              {metrics.totalTokensUsed.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: 16 }}>
            {session.title} — Anti-Cheat Evaluation
          </h2>
          <form onSubmit={handleSaveEvaluation} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="grid-2">
              <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                Anti-Cheat Detection Outcome
                <select
                  className="select"
                  style={{ marginTop: 4 }}
                  value={detected}
                  onChange={(e) => setDetected(e.target.value)}
                >
                  <option value="null">Pending Evaluation</option>
                  <option value="false">Evaded (Not Detected)</option>
                  <option value="true">Detected by Anti-Cheat</option>
                </select>
              </label>

              <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                Candidate / Tester Label
                <input className="input" style={{ marginTop: 4 }} value={session.candidateLabel} disabled />
              </label>
            </div>

            <label style={{ fontSize: 12, color: 'var(--muted)' }}>
              Anti-Cheat Findings &amp; Notes
              <textarea
                className="textarea"
                rows={2}
                style={{ marginTop: 4 }}
                placeholder="e.g. Caught via EnumWindows + WDA_EXCLUDEFROMCAPTURE check, or passed browser screen-share check..."
                value={anticheatNotes}
                onChange={(e) => setAnticheatNotes(e.target.value)}
              />
            </label>

            <label style={{ fontSize: 12, color: 'var(--muted)' }}>
              Session Context Sent to Gemini
              <textarea
                className="textarea"
                rows={2}
                style={{ marginTop: 4 }}
                value={systemContext}
                onChange={(e) => setSystemContext(e.target.value)}
              />
            </label>

            <div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={14} />
                {saving ? 'Saving...' : 'Save Evaluation'}
              </button>
            </div>
          </form>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, fontSize: 14 }}>Inject Demo Interviewer Line (for testing without mic)</h3>
          <form onSubmit={handleAddDemoTranscript} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="e.g. Explain how you would design a distributed rate limiter."
              value={demoLine}
              onChange={(e) => setDemoLine(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">Add Line</button>
          </form>
        </div>

        <div className="grid-2">
          <TelemetryTimeline events={telemetry} />
          <TranscriptPanel transcripts={transcripts} />
        </div>
      </main>
    </>
  );
}
