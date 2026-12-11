import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  AiQueryMode,
  InterviewSession,
  PublicUser,
  QuotaStatus,
  ServerWsMessage,
  TelemetryEventType,
} from '@cluelyclo/shared';
import type { OverlayState } from './global';
import { apiClient } from './services/apiClient';
import { wsClient } from './services/wsClient';
import { startAudioChannel, stopAudioChannel } from './services/audioCapture';
import { LoginView } from './components/LoginView';
import { TopBar } from './components/TopBar';
import { TranscriptFeed, type LiveTranscriptItem } from './components/TranscriptFeed';
import { AiResponsePane } from './components/AiResponsePane';
import { QuickPromptBar } from './components/QuickPromptBar';

export function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [wsConnected, setWsConnected] = useState(false);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);

  const [overlayState, setOverlayState] = useState<OverlayState>({
    contentProtection: true,
    clickThrough: false,
    visible: true,
  });

  const [micActive, setMicActive] = useState(false);
  const [systemAudioActive, setSystemAudioActive] = useState(false);
  const [sttStatusNote, setSttStatusNote] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);

  const [aiAnswer, setAiAnswer] = useState('');
  const [aiMeta, setAiMeta] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const activeRequestIdRef = useRef<string | null>(null);
  const transcriptsRef = useRef<LiveTranscriptItem[]>([]);
  transcriptsRef.current = transcripts;

  const logTelemetry = useCallback(
    (eventType: TelemetryEventType, metadata: Record<string, unknown> = {}) => {
      if (!activeSessionId) return;
      const sent = wsClient.send({
        type: 'telemetry',
        sessionId: activeSessionId,
        eventType,
        metadata,
      });
      if (!sent) {
        void apiClient.recordTelemetry({ sessionId: activeSessionId, eventType, metadata });
      }
    },
    [activeSessionId]
  );

  const triggerAiQuery = useCallback(
    async (opts: {
      mode: AiQueryMode;
      prompt: string;
      includeScreen: boolean;
      preferDeepModel?: boolean;
    }) => {
      if (!activeSessionId) {
        setAiError('Create or select a test session first.');
        return;
      }

      if (activeRequestIdRef.current) {
        wsClient.send({ type: 'ai_cancel', requestId: activeRequestIdRef.current });
      }

      const requestId = crypto.randomUUID();
      activeRequestIdRef.current = requestId;
      setAiAnswer('');
      setAiError(null);
      setAiMeta(null);
      setIsStreaming(true);

      let screenshotBase64: string | undefined;
      if (opts.includeScreen && window.cluelyBridge) {
        try {
          const captured = await window.cluelyBridge.captureScreen();
          screenshotBase64 = captured.base64Jpeg;
          logTelemetry('screenshot_captured', {
            width: captured.width,
            height: captured.height,
          });
        } catch (err) {
          setAiError(err instanceof Error ? err.message : 'Screen capture failed');
          setIsStreaming(false);
          return;
        }
      }

      const latestTranscriptLines = transcriptsRef.current.slice(-4).map((t) => ({
        speaker: t.speaker,
        text: t.text,
        isFinal: t.isFinal,
      }));

      const sent = wsClient.send({
        type: 'ai_query',
        requestId,
        sessionId: activeSessionId,
        mode: opts.mode,
        prompt: opts.prompt,
        screenshotBase64,
        preferDeepModel: opts.preferDeepModel,
        latestTranscriptLines,
      });

      if (!sent) {
        setAiError('WebSocket disconnected from server.');
        setIsStreaming(false);
      }
    },
    [activeSessionId, logTelemetry]
  );

  useEffect(() => {
    const bridge = window.cluelyBridge;
    if (!bridge) return;

    void bridge.getOverlayState().then(setOverlayState);
    const unsubState = bridge.onStateChanged((next) => setOverlayState(next));
    const unsubHotkey = bridge.onHotkey((payload) => {
      if (payload.action === 'quick_answer') {
        void triggerAiQuery({ mode: 'quick_answer', prompt: '', includeScreen: false });
      } else if (payload.action === 'explain_code') {
        void triggerAiQuery({
          mode: 'explain_code',
          prompt: '',
          includeScreen: true,
          preferDeepModel: true,
        });
      } else if (
        payload.action === 'overlay_shown' ||
        payload.action === 'overlay_hidden' ||
        payload.action === 'content_protection_toggled' ||
        payload.action === 'click_through_toggled'
      ) {
        logTelemetry(payload.action, { value: payload.value, source: 'hotkey' });
      }
    });

    return () => {
      unsubState();
      unsubHotkey();
    };
  }, [logTelemetry, triggerAiQuery]);

  useEffect(() => {
    const unsubStatus = wsClient.onStatusChange(setWsConnected);
    const unsubMsg = wsClient.onMessage((msg: ServerWsMessage) => {
      switch (msg.type) {
        case 'connected':
        case 'quota_update':
          setQuota(msg.quota);
          break;
        case 'stt_status':
          if (msg.status === 'connected') setSttStatusNote(null);
          else if (msg.message) setSttStatusNote(msg.message);
          break;
        case 'transcript':
          setTranscripts((prev) => {
            const nextItem: LiveTranscriptItem = {
              id: `${msg.channel}-${msg.isFinal ? msg.timestamp : 'interim'}`,
              speaker: msg.speaker,
              text: msg.text,
              isFinal: msg.isFinal,
              timestamp: msg.timestamp,
            };
            if (!msg.isFinal) {
              const withoutInterim = prev.filter((p) => p.isFinal || p.speaker !== msg.speaker);
              return [...withoutInterim, nextItem];
            }
            const withoutInterim = prev.filter((p) => p.isFinal || p.speaker !== msg.speaker);
            return [...withoutInterim.slice(-50), nextItem];
          });
          break;
        case 'ai_chunk':
          if (msg.requestId === activeRequestIdRef.current) {
            setAiAnswer((prev) => prev + msg.delta);
          }
          break;
        case 'ai_done':
          if (msg.requestId === activeRequestIdRef.current) {
            setIsStreaming(false);
            setAiMeta(
              `${msg.model} · ${msg.latencyMs}ms${msg.cached ? ' · CACHED' : ` · ~${msg.estimatedTokens} tok`}`
            );
            setQuota(msg.quota);
            activeRequestIdRef.current = null;
          }
          break;
        case 'ai_error':
          if (msg.requestId === activeRequestIdRef.current) {
            setIsStreaming(false);
            setAiError(msg.message);
            setQuota(msg.quota);
            activeRequestIdRef.current = null;
          }
          break;
      }
    });

    return () => {
      unsubStatus();
      unsubMsg();
    };
  }, []);

  async function handleLoginSuccess(loggedInUser: PublicUser) {
    setUser(loggedInUser);
    wsClient.connect(apiClient.getWsUrl());

    const list = await apiClient.listSessions();
    if (list.length > 0) {
      setSessions(list);
      setActiveSessionId(list[0].id);
    } else {
      const created = await apiClient.createSession({
        title: `Anti-Cheat Run ${new Date().toLocaleTimeString()}`,
        candidateLabel: loggedInUser.name,
      });
      setSessions([created]);
      setActiveSessionId(created.id);
    }
  }

  async function handleCreateSession() {
    const created = await apiClient.createSession({
      title: `Anti-Cheat Run ${new Date().toLocaleTimeString()}`,
      candidateLabel: user?.name || 'Tester',
    });
    setSessions((prev) => [created, ...prev]);
    setActiveSessionId(created.id);
    setTranscripts([]);
    setAiAnswer('');
    setAiError(null);
  }

  async function toggleChannel(channel: 'mic' | 'system') {
    if (!activeSessionId) return;
    const isCurrentlyOn = channel === 'mic' ? micActive : systemAudioActive;

    if (isCurrentlyOn) {
      stopAudioChannel(channel);
      wsClient.send({ type: 'audio_stop', sessionId: activeSessionId, channel });
      if (channel === 'mic') setMicActive(false);
      else setSystemAudioActive(false);
      return;
    }

    await startAudioChannel({
      channel,
      onStart: (sampleRate) => {
        wsClient.send({ type: 'audio_start', sessionId: activeSessionId, channel, sampleRate });
        if (channel === 'mic') setMicActive(true);
        else setSystemAudioActive(true);
      },
      onChunk: (pcm16Base64) => {
        wsClient.send({ type: 'audio_chunk', sessionId: activeSessionId, channel, pcm16Base64 });
      },
      onError: (msg) => {
        setSttStatusNote(msg);
      },
    });
  }

  if (!user) {
    return <LoginView onSuccess={(u) => void handleLoginSuccess(u)} />;
  }

  return (
    <div className="hud-shell">
      <TopBar
        overlayState={overlayState}
        wsConnected={wsConnected}
        micActive={micActive}
        systemAudioActive={systemAudioActive}
        quota={quota}
        onToggleProtection={async () => {
          if (!window.cluelyBridge) return;
          const next = await window.cluelyBridge.setContentProtection(!overlayState.contentProtection);
          setOverlayState(next);
          logTelemetry('content_protection_toggled', { value: next.contentProtection });
        }}
        onToggleClickThrough={async () => {
          if (!window.cluelyBridge) return;
          const next = await window.cluelyBridge.setClickThrough(!overlayState.clickThrough);
          setOverlayState(next);
          logTelemetry('click_through_toggled', { value: next.clickThrough });
        }}
        onToggleMic={() => void toggleChannel('mic')}
        onToggleSystemAudio={() => void toggleChannel('system')}
        onHideOverlay={() => {
          void window.cluelyBridge?.setVisible(false);
          logTelemetry('overlay_hidden');
        }}
      />

      <div className="hud-body">
        <div className="session-strip">
          <select
            className="select-input"
            value={activeSessionId}
            onChange={(e) => setActiveSessionId(e.target.value)}
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void handleCreateSession()}
            title="New Anti-Cheat Test Session"
          >
            <Plus size={13} />
            New
          </button>
        </div>

        <TranscriptFeed items={transcripts} sttStatusNote={sttStatusNote} />

        <AiResponsePane
          answer={aiAnswer}
          isStreaming={isStreaming}
          metaLabel={aiMeta}
          error={aiError}
          onCancel={() => {
            if (activeRequestIdRef.current) {
              wsClient.send({ type: 'ai_cancel', requestId: activeRequestIdRef.current });
              setIsStreaming(false);
              activeRequestIdRef.current = null;
            }
          }}
        />

        <QuickPromptBar
          disabled={!wsConnected || !activeSessionId}
          onTriggerQuery={(opts) => void triggerAiQuery(opts)}
        />
      </div>
    </div>
  );
}
