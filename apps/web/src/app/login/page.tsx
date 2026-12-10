'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, Shield } from 'lucide-react';
import { webApi } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('admin@cluelyclo.local');
  const [password, setPassword] = useState('admin1234');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await webApi.login(email, password);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setOtpHint(null);
    try {
      const res = await webApi.requestOtp(email);
      setOtpSent(true);
      setOtpHint(
        res.sandboxCode
          ? `${res.message} Sandbox code: ${res.sandboxCode}`
          : res.message
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send code');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await webApi.verifyOtp(email, otpCode);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container" style={{ maxWidth: 440, marginTop: 80 }}>
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Shield size={22} color="#34d399" />
          <h1 style={{ margin: 0, fontSize: 18 }}>CluelyClo Dashboard Login</h1>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={`btn ${mode === 'password' ? 'btn-primary' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('password');
              setError(null);
            }}
          >
            Password
          </button>
          <button
            type="button"
            className={`btn ${mode === 'otp' ? 'btn-primary' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('otp');
              setError(null);
            }}
          >
            <Mail size={14} />
            Email Code (Resend)
          </button>
        </div>

        {mode === 'password' ? (
          <form onSubmit={handlePasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ fontSize: 12, color: 'var(--muted)' }}>
              Email
              <input
                className="input"
                style={{ marginTop: 4 }}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            <label style={{ fontSize: 12, color: 'var(--muted)' }}>
              Password
              <input
                className="input"
                style={{ marginTop: 4 }}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>

            {error && <div className="pill pill-red">{error}</div>}

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form
            onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <label style={{ fontSize: 12, color: 'var(--muted)' }}>
              Work or Tester Email
              <input
                className="input"
                style={{ marginTop: 4 }}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            {otpSent && (
              <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                6-Digit Email Code
                <input
                  className="input"
                  style={{ marginTop: 4, letterSpacing: 4 }}
                  placeholder="123456"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  required
                />
              </label>
            )}

            {otpHint && <div className="pill pill-green" style={{ whiteSpace: 'normal' }}>{otpHint}</div>}
            {error && <div className="pill pill-red">{error}</div>}

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Please wait...' : otpSent ? 'Verify Code & Sign In' : 'Send Code via Resend'}
            </button>

            {otpSent && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setOtpSent(false);
                  setOtpCode('');
                  setOtpHint(null);
                }}
              >
                Use another email / resend
              </button>
            )}
          </form>
        )}
      </div>
    </main>
  );
}
