'use client';

import type { QuotaStatus } from '@cluelyclo/shared';

interface QuotaCardProps {
  quota: QuotaStatus | null;
}

function Meter({ label, used, limit, unit = '' }: { label: string; used: number; limit: number; unit?: string }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const barColor = pct > 85 ? 'var(--red)' : pct > 60 ? 'var(--amber)' : 'var(--green)';

  return (
    <div className="card" style={{ padding: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
        <span>{label}</span>
        <span>{pct}%</span>
      </div>
      <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>
        {used.toLocaleString()}
        {unit} <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>/ {limit.toLocaleString()}{unit}</span>
      </div>
      <div
        style={{
          marginTop: 10,
          height: 6,
          borderRadius: 999,
          background: 'rgba(148, 163, 184, 0.15)',
          overflow: 'hidden',
        }}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: barColor }} />
      </div>
    </div>
  );
}

export function QuotaCard({ quota }: QuotaCardProps) {
  if (!quota) {
    return (
      <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>
        Loading Gemini &amp; Deepgram quota telemetry...
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>Rate-Limit &amp; Quota Protection</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <span className="pill pill-blue">Model: {quota.activeModel}</span>
          <span className="pill pill-green">Cache Hits Today: {quota.cacheHitsToday}</span>
        </div>
      </div>

      <div className="grid-4">
        <Meter label="Gemini RPM (60s window)" used={quota.rpmUsed} limit={quota.rpmLimit} />
        <Meter label="Gemini TPM (60s window)" used={quota.tpmUsed} limit={quota.tpmLimit} />
        <Meter label="Daily AI Requests" used={quota.dailyRequestsUsed} limit={quota.dailyRequestsLimit} />
        <Meter
          label="Deepgram Audio Today"
          used={quota.deepgramSecondsToday}
          limit={quota.deepgramSecondsLimit}
          unit="s"
        />
      </div>
    </div>
  );
}
