import { Copy, Check, Square } from 'lucide-react';
import { useState } from 'react';

interface AiResponsePaneProps {
  answer: string;
  isStreaming: boolean;
  metaLabel: string | null;
  error: string | null;
  onCancel: () => void;
}

export function AiResponsePane({
  answer,
  isStreaming,
  metaLabel,
  error,
  onCancel,
}: AiResponsePaneProps) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    if (!answer) return;
    void navigator.clipboard.writeText(answer);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="pane" style={{ flex: 1, minHeight: 160 }}>
      <div className="pane-header">
        <span>Gemini Assistant</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {metaLabel && <span className="badge badge-blue">{metaLabel}</span>}
          {isStreaming && (
            <button type="button" className="icon-btn" onClick={onCancel} title="Stop streaming">
              <Square size={10} />
              Stop
            </button>
          )}
          {answer && (
            <button type="button" className="icon-btn" onClick={handleCopy} title="Copy answer">
              {copied ? <Check size={11} /> : <Copy size={11} />}
            </button>
          )}
        </div>
      </div>

      <div className="pane-scroll" style={{ flex: 1, whiteSpace: 'pre-wrap' }}>
        {error ? (
          <div className="badge badge-red" style={{ borderRadius: 8, padding: '8px 10px', whiteSpace: 'normal' }}>
            {error}
          </div>
        ) : answer ? (
          <div>{answer}</div>
        ) : (
          <div style={{ color: '#64748b', fontSize: 11 }}>
            Hotkeys: <b>Ctrl+Shift+A</b> (Quick Answer) · <b>Ctrl+Shift+S</b> (Screen+Code) ·{' '}
            <b>Ctrl+Shift+Space</b> (Show/Hide)
          </div>
        )}
      </div>
    </div>
  );
}
