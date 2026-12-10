import { useState, type FormEvent } from 'react';
import { Mail, Shield } from 'lucide-react';
import type { PublicUser } from '@cluelyclo/shared';
import { apiClient } from '../services/apiClient';

interface LoginViewProps {
  onSuccess: (user: PublicUser, token: string) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [serverUrl, setServerUrl] = useState(apiClient.getBaseUrl());
  const [email, setEmail] = useState('admin@cluelyclo.local');
  const [password, setPassword] = useState('admin1234');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      apiClient.setBaseUrl(serverUrl);
      const res = await apiClient.login(email, password);
      onSuccess(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleOtpSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      apiClient.setBaseUrl(serverUrl);
      if (!otpSent) {
        const res = await apiClient.requestOtp(email);
        setOtpSent(true);
        setOtpHint(
          res.sandboxCode ? `${res.message} Sandbox code: ${res.sandboxCode}` : res.message
        );
      } else {
        const res = await apiClient.verifyOtp(email, otpCode);
        onSuccess(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="hud-shell">
      <div className="topbar drag-region">
        <div className="topbar-title">
          <Shield size={14} className="text-emerald-400" />
          <span>CluelyClo Benchmark HUD</span>
        </div>
        <span className="badge badge-green">Windows Overlay</span>
      </div>

      <form
        onSubmit={mode === 'password' ? handlePasswordSubmit : handleOtpSubmit}
        className="hud-body"
        style={{ justifyContent: 'center', gap: 10 }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`icon-btn ${mode === 'password' ? 'active' : ''}`}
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
            className={`icon-btn ${mode === 'otp' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('otp');
              setError(null);
            }}
          >
            <Mail size={12} />
            Resend Code
          </button>
        </div>

        <label style={{ fontSize: 11, color: '#94a3b8' }}>
          Server URL
          <input
            className="text-input"
            style={{ marginTop: 4 }}
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            required
          />
        </label>

        <label style={{ fontSize: 11, color: '#94a3b8' }}>
          Email
          <input
            className="text-input"
            style={{ marginTop: 4 }}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        {mode === 'password' ? (
          <label style={{ fontSize: 11, color: '#94a3b8' }}>
            Password
            <input
              className="text-input"
              style={{ marginTop: 4 }}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
        ) : (
          otpSent && (
            <label style={{ fontSize: 11, color: '#94a3b8' }}>
              6-Digit Code
              <input
                className="text-input"
                style={{ marginTop: 4, letterSpacing: 4 }}
                maxLength={6}
                placeholder="123456"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                required
              />
            </label>
          )
        )}

        {otpHint && (
          <div className="badge badge-green" style={{ borderRadius: 8, padding: '6px 10px', whiteSpace: 'normal' }}>
            {otpHint}
          </div>
        )}

        {error && (
          <div className="badge badge-red" style={{ borderRadius: 8, padding: '6px 10px' }}>
            {error}
          </div>
        )}

        <button type="submit" className="primary-btn" disabled={loading}>
          {loading
            ? 'Please wait...'
            : mode === 'password'
              ? 'Connect Overlay'
              : otpSent
                ? 'Verify Code & Connect'
                : 'Send Login Code'}
        </button>
      </form>
    </div>
  );
}
