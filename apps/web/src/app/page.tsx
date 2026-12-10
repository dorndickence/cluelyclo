'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw } from 'lucide-react';
import type { InterviewSession, PublicUser, QuotaStatus } from '@cluelyclo/shared';
import { getStoredToken, webApi } from '@/lib/api';
import { Navbar } from '@/components/Navbar';
import { QuotaCard } from '@/components/QuotaCard';
import { SessionList } from '@/components/SessionList';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [candidateLabel, setCandidateLabel] = useState('Tester-01');
  const [systemContext, setSystemContext] = useState('');
  const [creating, setCreating] = useState(false);

  async function refresh() {
    const [q, s] = await Promise.all([webApi.getQuota(), webApi.listSessions()]);
    setQuota(q);
    setSessions(s);
  }

  useEffect(() => {
    if (!getStoredToken()) {
      router.push('/login');
      return;
    }

    void (async () => {
      try {
        const me = await webApi.me();
        setUser(me);
        await refresh();
      } catch {
        router.push('/login');
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      await webApi.createSession({
        title: title.trim(),
        candidateLabel: candidateLabel.trim() || 'Tester-01',
        systemContext: systemContext.trim(),
      });
      setTitle('');
      setSystemContext('');
      await refresh();
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return <main className="container">Loading dashboard...</main>;
  }

  return (
    <>
      <Navbar userEmail={user?.email} userRole={user?.role} />
      <main className="container" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <QuotaCard quota={quota} />

        <div className="card">
          <h2 style={{ marginTop: 0, marginBottom: 12, fontSize: 15 }}>
            New Anti-Cheat Benchmark Session
          </h2>
          <form onSubmit={handleCreateSession} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="grid-2">
              <input
                className="input"
                placeholder="Session title (e.g. Proctor v2.4 - Coding Test)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <input
                className="input"
                placeholder="Candidate / Tester label"
                value={candidateLabel}
                onChange={(e) => setCandidateLabel(e.target.value)}
              />
            </div>

            <textarea
              className="textarea"
              rows={3}
              placeholder="Optional interview context (role, resume notes, or test instructions for Gemini)..."
              value={systemContext}
              onChange={(e) => setSystemContext(e.target.value)}
            />

            <div>
              <button type="submit" className="btn btn-primary" disabled={creating}>
                <Plus size={14} />
                {creating ? 'Creating...' : 'Create Test Session'}
              </button>
            </div>
          </form>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>Benchmark Sessions ({sessions.length})</h2>
            <button type="button" className="btn" onClick={() => void refresh()}>
              <RefreshCw size={13} />
              Refresh
            </button>
          </div>
          <SessionList sessions={sessions} />
        </div>
      </main>
    </>
  );
}
