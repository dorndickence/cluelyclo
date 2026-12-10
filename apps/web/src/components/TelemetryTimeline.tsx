'use client';

import type { TelemetryEvent } from '@cluelyclo/shared';

interface TelemetryTimelineProps {
  events: TelemetryEvent[];
}

function badgeClass(type: TelemetryEvent['eventType']): string {
  switch (type) {
    case 'anticheat_flag_observed':
    case 'ai_query_rate_limited':
      return 'pill-red';
    case 'ai_query_cached':
    case 'session_started':
      return 'pill-green';
    case 'screenshot_captured':
    case 'content_protection_toggled':
      return 'pill-amber';
    default:
      return 'pill-blue';
  }
}

export function TelemetryTimeline({ events }: TelemetryTimelineProps) {
  return (
    <div className="card">
      <h3 style={{ marginTop: 0, marginBottom: 12, fontSize: 15 }}>
        Anti-Cheat Correlation Telemetry ({events.length} events)
      </h3>

      {events.length === 0 ? (
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>No telemetry events recorded yet.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 440, overflowY: 'auto' }}>
          {events.map((ev) => (
            <div
              key={ev.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                padding: '8px 10px',
                borderRadius: 8,
                background: '#0b1220',
                border: '1px solid var(--border)',
                fontSize: 12,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`pill ${badgeClass(ev.eventType)}`}>{ev.eventType}</span>
                  {ev.latencyMs !== null && (
                    <span style={{ color: 'var(--muted)' }}>{ev.latencyMs} ms</span>
                  )}
                </div>
                {Object.keys(ev.metadata).length > 0 && (
                  <pre
                    style={{
                      margin: '6px 0 0',
                      color: 'var(--muted)',
                      fontSize: 11,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {JSON.stringify(ev.metadata)}
                  </pre>
                )}
              </div>

              <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', fontSize: 11 }}>
                {new Date(ev.createdAt).toISOString().replace('T', ' ').slice(0, 23)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
