import type { AiQueryMode, AudioChannel, QuotaStatus, TelemetryEventType } from './types';

export type ClientWsMessage =
  | {
      type: 'audio_start';
      sessionId: string;
      channel: AudioChannel;
      sampleRate: number;
    }
  | {
      type: 'audio_chunk';
      sessionId: string;
      channel: AudioChannel;
      /** Base64 encoded PCM16 mono audio buffer */
      pcm16Base64: string;
    }
  | {
      type: 'audio_stop';
      sessionId: string;
      channel: AudioChannel;
    }
  | {
      type: 'ai_query';
      requestId: string;
      sessionId: string;
      mode: AiQueryMode;
      prompt: string;
      screenshotBase64?: string;
      preferDeepModel?: boolean;
      latestTranscriptLines?: Array<{
        speaker: 'candidate' | 'interviewer';
        text: string;
        isFinal: boolean;
      }>;
    }
  | {
      type: 'ai_cancel';
      requestId: string;
    }
  | {
      type: 'telemetry';
      sessionId: string;
      eventType: TelemetryEventType;
      metadata?: Record<string, unknown>;
      latencyMs?: number;
    }
  | {
      type: 'ping';
    };

export type ServerWsMessage =
  | {
      type: 'connected';
      userId: string;
      quota: QuotaStatus;
    }
  | {
      type: 'transcript';
      sessionId: string;
      channel: AudioChannel;
      speaker: 'candidate' | 'interviewer';
      text: string;
      isFinal: boolean;
      confidence: number;
      timestamp: string;
    }
  | {
      type: 'stt_status';
      sessionId: string;
      channel: AudioChannel;
      status: 'connected' | 'paused_idle' | 'closed' | 'error';
      message?: string;
    }
  | {
      type: 'ai_chunk';
      requestId: string;
      delta: string;
      model: string;
    }
  | {
      type: 'ai_done';
      requestId: string;
      model: string;
      cached: boolean;
      estimatedTokens: number;
      latencyMs: number;
      quota: QuotaStatus;
    }
  | {
      type: 'ai_error';
      requestId: string;
      code: 'RATE_LIMITED' | 'QUOTA_EXCEEDED' | 'PROVIDER_ERROR' | 'CANCELLED' | 'BAD_REQUEST';
      message: string;
      retryAfterMs?: number;
      quota: QuotaStatus;
    }
  | {
      type: 'quota_update';
      quota: QuotaStatus;
    }
  | {
      type: 'pong';
    };
