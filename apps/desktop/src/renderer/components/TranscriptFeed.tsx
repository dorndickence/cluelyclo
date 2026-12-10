export interface LiveTranscriptItem {
  id: string;
  speaker: 'candidate' | 'interviewer';
  text: string;
  isFinal: boolean;
  timestamp: string;
}

interface TranscriptFeedProps {
  items: LiveTranscriptItem[];
  sttStatusNote: string | null;
}

export function TranscriptFeed({ items, sttStatusNote }: TranscriptFeedProps) {
  return (
    <div className="pane" style={{ maxHeight: 155, minHeight: 96 }}>
      <div className="pane-header">
        <span>Live Transcript (Deepgram Nova-3)</span>
        {sttStatusNote && <span style={{ color: '#fbbf24', fontWeight: 500 }}>{sttStatusNote}</span>}
      </div>

      <div className="pane-scroll" style={{ flex: 1 }}>
        {items.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: 11 }}>
            Toggle <b>Sys</b> or <b>Mic</b> above to stream live audio, or run AI directly with screen context.
          </div>
        ) : (
          items.slice(-14).map((item) => (
            <div
              key={item.id}
              style={{
                marginBottom: 5,
                opacity: item.isFinal ? 1 : 0.65,
              }}
            >
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 10,
                  marginRight: 6,
                  color: item.speaker === 'interviewer' ? '#60a5fa' : '#34d399',
                }}
              >
                {item.speaker === 'interviewer' ? 'INT' : 'YOU'}
              </span>
              <span>{item.text}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
