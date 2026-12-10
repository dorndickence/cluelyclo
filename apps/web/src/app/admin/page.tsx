'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type {
  AdminSessionSummary,
  AdminUserSummary,
  BillingPlanId,
  PublicUser,
  UserRole,
} from '@cluelyclo/shared';
import { getStoredToken, webApi } from '@/lib/api';
import { Navbar } from '@/components/Navbar';

export default function AdminPage() {
  const router = useRouter();
  const [me, setMe] = useState<PublicUser | null>(null);
  const [overview, setOverview] = useState<{
    databaseDriver: string;
    totalUsers: number;
    totalSessions: number;
    activeSessions: number;
    totalTelemetryEvents: number;
    aiRequestsToday: number;
    aiTokensToday: number;
  } | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [sessions, setSessions] = useState<AdminSessionSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('tester');
  const [creating, setCreating] = useState(false);

  const loadAll = useCallback(async () => {
    const [ov, us, sess] = await Promise.all([
      webApi.getAdminOverview(),
      webApi.getAdminUsers(),
      webApi.getAdminSessions(),
    ]);
    setOverview(ov);
    setUsers(us);
    setSessions(sess);
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      router.push('/login');
      return;
    }

    void (async () => {
      try {
        const user = await webApi.me();
        setMe(user);
        if (user.role !== 'admin') {
          setError('Admin privileges are required to view this page.');
          return;
        }
        await loadAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin console');
      }
    })();
  }, [loadAll, router]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await webApi.adminCreateUser({
        email: newEmail.trim(),
        name: newName.trim(),
        password: newPassword,
        role: newRole,
      });
      setNewEmail('');
      setNewName('');
      setNewPassword('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <Navbar userEmail={me?.email} userRole={me?.role} />
      <main className="container" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link href="/" className="btn">
            <ArrowLeft size={14} />
            Back to Dashboard
          </Link>
          <button type="button" className="btn" onClick={() => void loadAll()}>
            <RefreshCw size={14} />
            Refresh Admin Data
          </button>
        </div>

        {error && <div className="pill pill-red">{error}</div>}

        {overview && (
          <div className="grid-4">
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Users / Testers</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{overview.totalUsers}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>DB: {overview.databaseDriver}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Total Sessions</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{overview.totalSessions}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{overview.activeSessions} active</div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Telemetry Events</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{overview.totalTelemetryEvents}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>AI Requests Today</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{overview.aiRequestsToday}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                {overview.aiTokensToday.toLocaleString()} tokens
              </div>
            </div>
          </div>
        )}

        {me?.role === 'admin' && (
          <>
            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: 15 }}>Create Tester or Admin Account</h2>
              <form onSubmit={handleCreateUser} className="grid-4" style={{ alignItems: 'end' }}>
                <input
                  className="input"
                  type="email"
                  placeholder="Email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Full Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
                <input
                  className="input"
                  type="password"
                  placeholder="Password (min 6 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="select"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                  >
                    <option value="tester">Tester</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button type="submit" className="btn btn-primary" disabled={creating}>
                    <Plus size={14} />
                    Add
                  </button>
                </div>
              </form>
            </div>

            <div className="card" style={{ overflowX: 'auto' }}>
              <h2 style={{ marginTop: 0, fontSize: 15 }}>User, Role &amp; Plan Management ({users.length})</h2>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: '8px 6px' }}>User</th>
                    <th style={{ padding: '8px 6px' }}>Role</th>
                    <th style={{ padding: '8px 6px' }}>Plan</th>
                    <th style={{ padding: '8px 6px' }}>Today Usage</th>
                    <th style={{ padding: '8px 6px' }}>Sessions</th>
                    <th style={{ padding: '8px 6px' }}>Status</th>
                    <th style={{ padding: '8px 6px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((row) => {
                    const isSelf = row.user.id === me.id;
                    return (
                      <tr key={row.user.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '10px 6px' }}>
                          <div style={{ fontWeight: 600 }}>{row.user.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{row.user.email}</div>
                        </td>
                        <td style={{ padding: '10px 6px' }}>
                          <select
                            className="select"
                            style={{ width: 105, padding: '5px 8px' }}
                            value={row.user.role}
                            onChange={async (e) => {
                              await webApi.adminUpdateUser(row.user.id, {
                                role: e.target.value as UserRole,
                              });
                              await loadAll();
                            }}
                          >
                            <option value="tester">tester</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td style={{ padding: '10px 6px' }}>
                          <select
                            className="select"
                            style={{ width: 120, padding: '5px 8px' }}
                            value={row.planId}
                            onChange={async (e) => {
                              await webApi.adminUpdateUser(row.user.id, {
                                planId: e.target.value as BillingPlanId,
                              });
                              await loadAll();
                            }}
                          >
                            <option value="free">free</option>
                            <option value="pro">pro</option>
                            <option value="enterprise">enterprise</option>
                          </select>
                        </td>
                        <td style={{ padding: '10px 6px', fontSize: 12, color: 'var(--muted)' }}>
                          {row.dailyAiRequests} req · {row.dailyDeepgramSeconds}s STT
                        </td>
                        <td style={{ padding: '10px 6px' }}>{row.sessionCount}</td>
                        <td style={{ padding: '10px 6px' }}>
                          <span className={`pill ${row.user.disabled ? 'pill-red' : 'pill-green'}`}>
                            {row.user.disabled ? 'Disabled' : 'Active'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 6px', display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn"
                            disabled={isSelf}
                            onClick={async () => {
                              await webApi.adminUpdateUser(row.user.id, {
                                disabled: !row.user.disabled,
                              });
                              await loadAll();
                            }}
                          >
                            {row.user.disabled ? 'Enable' : 'Suspend'}
                          </button>
                          <button
                            type="button"
                            className="btn"
                            disabled={isSelf}
                            onClick={async () => {
                              await webApi.adminDeleteUser(row.user.id);
                              await loadAll();
                            }}
                            title="Delete user"
                          >
                            <Trash2 size={13} color="#f87171" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: 15 }}>All Team Benchmark Sessions ({sessions.length})</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {sessions.map((s) => (
                  <Link
                    key={s.id}
                    href={`/sessions/${s.id}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#0b1220',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{s.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        Owner: {s.ownerName} ({s.ownerEmail}) · Candidate: {s.candidateLabel}
                      </div>
                    </div>
                    <span
                      className={`pill ${
                        s.detectedByAnticheat === true
                          ? 'pill-red'
                          : s.detectedByAnticheat === false
                            ? 'pill-green'
                            : 'pill-amber'
                      }`}
                    >
                      {s.detectedByAnticheat === true
                        ? 'Detected'
                        : s.detectedByAnticheat === false
                          ? 'Evaded'
                          : 'Pending'}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );
}
