import { EyeOff, Eye, Mic, Volume2, MousePointer, Minus, ShieldCheck, ShieldAlert } from 'lucide-react';
import type { QuotaStatus } from '@cluelyclo/shared';
import type { OverlayState } from '../global';

interface TopBarProps {
  overlayState: OverlayState;
  wsConnected: boolean;
  micActive: boolean;
  systemAudioActive: boolean;
  quota: QuotaStatus | null;
  onToggleProtection: () => void;
  onToggleClickThrough: () => void;
  onToggleMic: () => void;
  onToggleSystemAudio: () => void;
  onHideOverlay: () => void;
}

export function TopBar({
  overlayState,
  wsConnected,
  micActive,
  systemAudioActive,
  quota,
  onToggleProtection,
  onToggleClickThrough,
  onToggleMic,
  onToggleSystemAudio,
  onHideOverlay,
}: TopBarProps) {
  return (
    <div className="topbar drag-region">
      <div className="topbar-title">
        <span
          className={`badge ${overlayState.contentProtection ? 'badge-green' : 'badge-amber'}`}
          title="Ctrl+Shift+P to toggle WDA_EXCLUDEFROMCAPTURE"
        >
          {overlayState.contentProtection ? <ShieldCheck size={11} /> : <ShieldAlert size={11} />}
          {overlayState.contentProtection ? 'Protected' : 'Visible'}
        </span>

        <span className={`badge ${wsConnected ? 'badge-blue' : 'badge-red'}`}>
          {wsConnected ? 'WS Live' : 'Offline'}
        </span>

        {quota && (
          <span className="badge badge-blue" title="Requests per minute & daily cap">
            RPM {quota.rpmUsed}/{quota.rpmLimit} · Day {quota.dailyRequestsUsed}/{quota.dailyRequestsLimit}
          </span>
        )}
      </div>

      <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <button
          type="button"
          className={`icon-btn ${systemAudioActive ? 'active' : ''}`}
          onClick={onToggleSystemAudio}
          title="Capture Windows System Audio (Interviewer)"
        >
          <Volume2 size={12} />
          Sys
        </button>

        <button
          type="button"
          className={`icon-btn ${micActive ? 'active' : ''}`}
          onClick={onToggleMic}
          title="Capture Microphone (Candidate)"
        >
          <Mic size={12} />
          Mic
        </button>

        <button
          type="button"
          className={`icon-btn ${overlayState.contentProtection ? 'active' : ''}`}
          onClick={onToggleProtection}
          title="Toggle WDA_EXCLUDEFROMCAPTURE (Ctrl+Shift+P)"
        >
          {overlayState.contentProtection ? <EyeOff size={12} /> : <Eye size={12} />}
        </button>

        <button
          type="button"
          className={`icon-btn ${overlayState.clickThrough ? 'active' : ''}`}
          onClick={onToggleClickThrough}
          title="Toggle Click-Through (Ctrl+Shift+I)"
        >
          <MousePointer size={12} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onHideOverlay}
          title="Hide Overlay (Ctrl+Shift+Space)"
        >
          <Minus size={12} />
        </button>
      </div>
    </div>
  );
}
