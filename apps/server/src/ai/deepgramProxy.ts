import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';
import type { AudioChannel } from '@cluelyclo/shared';
import { config } from '../config.js';
import { transcriptsRepo } from '../db/repositories/transcriptsRepo.js';
import { rateLimiter } from './rateLimiter.js';

type LiveConnection = ReturnType<ReturnType<typeof createClient>['listen']['live']>;

export interface DeepgramStreamCallbacks {
  onTranscript: (payload: {
    sessionId: string;
    channel: AudioChannel;
    speaker: 'candidate' | 'interviewer';
    text: string;
    isFinal: boolean;
    confidence: number;
    timestamp: string;
  }) => void;
  onStatus: (payload: {
    sessionId: string;
    channel: AudioChannel;
    status: 'connected' | 'paused_idle' | 'closed' | 'error';
    message?: string;
  }) => void;
}

interface ManagedStream {
  key: string;
  userId: string;
  sessionId: string;
  channel: AudioChannel;
  sampleRate: number;
  connection: LiveConnection | null;
  idleTimer: NodeJS.Timeout | null;
  bytesStreamed: number;
  isOpen: boolean;
}

/**
 * Manages live Deepgram Nova-3 WebSocket sessions per (sessionId, channel).
 */
export class DeepgramStreamManager {
  private readonly streams = new Map<string, ManagedStream>();
  private readonly pendingInterim = new Map<
    string,
    Partial<Record<AudioChannel, { speaker: 'candidate' | 'interviewer'; text: string; timestamp: string }>>
  >();

  private makeKey(sessionId: string, channel: AudioChannel): string {
    return `${sessionId}:${channel}`;
  }

  getPendingInterim(sessionId: string): Array<{
    channel: AudioChannel;
    speaker: 'candidate' | 'interviewer';
    text: string;
    timestamp: string;
  }> {
    const entry = this.pendingInterim.get(sessionId);
    if (!entry) return [];
    const out: Array<{
      channel: AudioChannel;
      speaker: 'candidate' | 'interviewer';
      text: string;
      timestamp: string;
    }> = [];
    for (const ch of ['system', 'mic'] as const) {
      const item = entry[ch];
      if (item && item.text.trim()) {
        out.push({ channel: ch, ...item });
      }
    }
    return out.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  async startStream(params: {
    userId: string;
    sessionId: string;
    channel: AudioChannel;
    sampleRate: number;
    callbacks: DeepgramStreamCallbacks;
  }): Promise<void> {
    const key = this.makeKey(params.sessionId, params.channel);
    this.stopStream(params.sessionId, params.channel);

    const quotaCheck = await rateLimiter.checkDeepgramQuota(params.userId);
    if (!quotaCheck.allowed) {
      params.callbacks.onStatus({
        sessionId: params.sessionId,
        channel: params.channel,
        status: 'error',
        message: quotaCheck.reason,
      });
      return;
    }

    if (!config.deepgramApiKey) {
      params.callbacks.onStatus({
        sessionId: params.sessionId,
        channel: params.channel,
        status: 'error',
        message: 'DEEPGRAM_API_KEY not set in apps/server/.env (live audio transcription disabled).',
      });
      return;
    }

    const deepgram = createClient(config.deepgramApiKey);
    const connection = deepgram.listen.live({
      model: config.deepgramModel,
      language: 'en',
      encoding: 'linear16',
      sample_rate: params.sampleRate,
      channels: 1,
      smart_format: true,
      interim_results: true,
      vad_events: true,
      endpointing: 300,
    });

    const managed: ManagedStream = {
      key,
      userId: params.userId,
      sessionId: params.sessionId,
      channel: params.channel,
      sampleRate: params.sampleRate,
      connection,
      idleTimer: null,
      bytesStreamed: 0,
      isOpen: false,
    };

    this.streams.set(key, managed);
    this.resetIdleTimer(managed, params.callbacks);

    connection.on(LiveTranscriptionEvents.Open, () => {
      managed.isOpen = true;
      params.callbacks.onStatus({
        sessionId: params.sessionId,
        channel: params.channel,
        status: 'connected',
      });
    });

    connection.on(LiveTranscriptionEvents.Transcript, (data) => {
      const alt = data.channel?.alternatives?.[0];
      const text = alt?.transcript?.trim();
      if (!text) return;

      const isFinal = Boolean(data.is_final);
      const confidence = typeof alt?.confidence === 'number' ? alt.confidence : 1.0;
      const speaker = params.channel === 'mic' ? 'candidate' : 'interviewer';
      const timestamp = new Date().toISOString();

      const sessionInterim = this.pendingInterim.get(params.sessionId) ?? {};
      if (isFinal) {
        delete sessionInterim[params.channel];
        this.pendingInterim.set(params.sessionId, sessionInterim);
        void transcriptsRepo.insert({
          sessionId: params.sessionId,
          channel: params.channel,
          speaker,
          text,
          isFinal: true,
          confidence,
        });
      } else {
        sessionInterim[params.channel] = { speaker, text, timestamp };
        this.pendingInterim.set(params.sessionId, sessionInterim);
      }

      params.callbacks.onTranscript({
        sessionId: params.sessionId,
        channel: params.channel,
        speaker,
        text,
        isFinal,
        confidence,
        timestamp,
      });
    });

    connection.on(LiveTranscriptionEvents.Error, (err) => {
      params.callbacks.onStatus({
        sessionId: params.sessionId,
        channel: params.channel,
        status: 'error',
        message: err instanceof Error ? err.message : 'Deepgram WebSocket error',
      });
    });

    connection.on(LiveTranscriptionEvents.Close, () => {
      managed.isOpen = false;
      params.callbacks.onStatus({
        sessionId: params.sessionId,
        channel: params.channel,
        status: 'closed',
      });
    });
  }

  async sendAudioChunk(
    sessionId: string,
    channel: AudioChannel,
    pcm16Base64: string,
    callbacks: DeepgramStreamCallbacks
  ): Promise<void> {
    const key = this.makeKey(sessionId, channel);
    const managed = this.streams.get(key);
    if (!managed || !managed.connection || !managed.isOpen) return;

    const quotaCheck = await rateLimiter.checkDeepgramQuota(managed.userId);
    if (!quotaCheck.allowed) {
      this.stopStream(sessionId, channel);
      callbacks.onStatus({
        sessionId,
        channel,
        status: 'error',
        message: quotaCheck.reason,
      });
      return;
    }

    const buf = Buffer.from(pcm16Base64, 'base64');
    if (buf.length === 0) return;

    const seconds = buf.length / (managed.sampleRate * 2);
    managed.bytesStreamed += buf.length;
    void rateLimiter.recordDeepgramSeconds(managed.userId, seconds);

    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    managed.connection.send(arrayBuffer);
    this.resetIdleTimer(managed, callbacks);
  }

  stopStream(sessionId: string, channel: AudioChannel): void {
    const key = this.makeKey(sessionId, channel);
    const managed = this.streams.get(key);
    if (!managed) return;

    if (managed.idleTimer) {
      clearTimeout(managed.idleTimer);
    }
    try {
      managed.connection?.requestClose();
    } catch {
      // Ignore close errors
    }
    this.streams.delete(key);
  }

  stopAllForSession(sessionId: string): void {
    for (const stream of Array.from(this.streams.values())) {
      if (stream.sessionId === sessionId) {
        this.stopStream(stream.sessionId, stream.channel);
      }
    }
  }

  private resetIdleTimer(managed: ManagedStream, callbacks: DeepgramStreamCallbacks): void {
    if (managed.idleTimer) clearTimeout(managed.idleTimer);
    managed.idleTimer = setTimeout(() => {
      this.stopStream(managed.sessionId, managed.channel);
      callbacks.onStatus({
        sessionId: managed.sessionId,
        channel: managed.channel,
        status: 'paused_idle',
        message: 'Deepgram stream paused after idle timeout to preserve quota.',
      });
    }, config.deepgramIdleTimeoutMs);
  }
}

export const deepgramManager = new DeepgramStreamManager();
