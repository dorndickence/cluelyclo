import type { ClientWsMessage, ServerWsMessage } from '@cluelyclo/shared';
import { aiQuerySchema, createTelemetrySchema } from '@cluelyclo/shared';
import { sessionsRepo } from '../db/repositories/sessionsRepo.js';
import { transcriptsRepo } from '../db/repositories/transcriptsRepo.js';
import { telemetryRepo } from '../db/repositories/telemetryRepo.js';
import { rateLimiter } from '../ai/rateLimiter.js';
import { AiResponseCache, responseCache } from '../ai/responseCache.js';
import { buildGeminiPrompt } from '../ai/contextBuilder.js';
import { streamGeminiResponse } from '../ai/geminiClient.js';
import { deepgramManager } from '../ai/deepgramProxy.js';

export interface WsSocket {
  readyState: number;
  OPEN: number;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
}

export interface WsConnectionState {
  userId: string;
  activeAiControllers: Map<string, AbortController>;
  activeSessions: Set<string>;
}

function sendJson(socket: WsSocket, msg: ServerWsMessage): void {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}

export async function handleWsMessage(
  socket: WsSocket,
  state: WsConnectionState,
  rawMessage: string
): Promise<void> {
  let msg: ClientWsMessage;
  try {
    msg = JSON.parse(rawMessage) as ClientWsMessage;
  } catch {
    return;
  }

  switch (msg.type) {
    case 'ping': {
      sendJson(socket, { type: 'pong' });
      return;
    }

    case 'telemetry': {
      const parsed = createTelemetrySchema.safeParse({
        sessionId: msg.sessionId,
        eventType: msg.eventType,
        metadata: msg.metadata ?? {},
        latencyMs: msg.latencyMs ?? null,
      });
      if (!parsed.success) return;
      const session = await sessionsRepo.findByIdForUser(parsed.data.sessionId, state.userId);
      if (!session) return;

      await telemetryRepo.record({
        sessionId: parsed.data.sessionId,
        userId: state.userId,
        eventType: parsed.data.eventType,
        metadata: parsed.data.metadata,
        latencyMs: parsed.data.latencyMs,
      });
      return;
    }

    case 'audio_start': {
      const session = await sessionsRepo.findByIdForUser(msg.sessionId, state.userId);
      if (!session) return;
      state.activeSessions.add(msg.sessionId);

      await telemetryRepo.record({
        sessionId: msg.sessionId,
        userId: state.userId,
        eventType: 'audio_capture_started',
        metadata: { channel: msg.channel, sampleRate: msg.sampleRate },
      });

      await deepgramManager.startStream({
        userId: state.userId,
        sessionId: msg.sessionId,
        channel: msg.channel,
        sampleRate: msg.sampleRate || 16000,
        callbacks: {
          onTranscript: (payload) => sendJson(socket, { type: 'transcript', ...payload }),
          onStatus: (payload) => sendJson(socket, { type: 'stt_status', ...payload }),
        },
      });
      return;
    }

    case 'audio_chunk': {
      await deepgramManager.sendAudioChunk(msg.sessionId, msg.channel, msg.pcm16Base64, {
        onTranscript: (payload) => sendJson(socket, { type: 'transcript', ...payload }),
        onStatus: (payload) => sendJson(socket, { type: 'stt_status', ...payload }),
      });
      return;
    }

    case 'audio_stop': {
      deepgramManager.stopStream(msg.sessionId, msg.channel);
      await telemetryRepo.record({
        sessionId: msg.sessionId,
        userId: state.userId,
        eventType: 'audio_capture_stopped',
        metadata: { channel: msg.channel },
      });
      sendJson(socket, {
        type: 'quota_update',
        quota: await rateLimiter.getQuotaStatus(state.userId),
      });
      return;
    }

    case 'ai_cancel': {
      const ctrl = state.activeAiControllers.get(msg.requestId);
      if (ctrl) {
        ctrl.abort();
        state.activeAiControllers.delete(msg.requestId);
      }
      return;
    }

    case 'ai_query': {
      await handleAiQuery(socket, state, msg);
      return;
    }
  }
}

async function handleAiQuery(
  socket: WsSocket,
  state: WsConnectionState,
  msg: Extract<ClientWsMessage, { type: 'ai_query' }>
): Promise<void> {
  const startedAt = Date.now();
  const parsed = aiQuerySchema.safeParse({
    sessionId: msg.sessionId,
    mode: msg.mode,
    prompt: msg.prompt,
    screenshotBase64: msg.screenshotBase64,
    preferDeepModel: msg.preferDeepModel,
    latestTranscriptLines: msg.latestTranscriptLines,
  });

  if (!parsed.success) {
    sendJson(socket, {
      type: 'ai_error',
      requestId: msg.requestId,
      code: 'BAD_REQUEST',
      message: 'Invalid AI query payload.',
      quota: await rateLimiter.getQuotaStatus(state.userId),
    });
    return;
  }

  const session = await sessionsRepo.findByIdForUser(parsed.data.sessionId, state.userId);
  if (!session) {
    sendJson(socket, {
      type: 'ai_error',
      requestId: msg.requestId,
      code: 'BAD_REQUEST',
      message: 'Session not found.',
      quota: await rateLimiter.getQuotaStatus(state.userId),
    });
    return;
  }

  const dbTranscripts = await transcriptsRepo.listRecentForPrompt(session.id, 10);
  const pendingInterims = deepgramManager.getPendingInterim(session.id);

  // Merge DB finalized lines with any live interim transcripts (from server Deepgram or client UI)
  const mergedTranscripts = [...dbTranscripts];
  for (const interim of pendingInterims) {
    const last = mergedTranscripts[mergedTranscripts.length - 1];
    if (!last || last.text.trim() !== interim.text.trim()) {
      mergedTranscripts.push({
        id: `interim-${interim.channel}`,
        sessionId: session.id,
        channel: interim.channel,
        speaker: interim.speaker,
        text: interim.text,
        isFinal: false,
        confidence: 1,
        createdAt: interim.timestamp,
      });
    }
  }
  if (parsed.data.latestTranscriptLines && parsed.data.latestTranscriptLines.length > 0) {
    for (const line of parsed.data.latestTranscriptLines) {
      const trimmed = line.text.trim();
      if (!trimmed) continue;
      const alreadyPresent = mergedTranscripts
        .slice(-4)
        .some((t) => t.text.trim() === trimmed);
      if (!alreadyPresent) {
        mergedTranscripts.push({
          id: `client-${mergedTranscripts.length}`,
          sessionId: session.id,
          channel: line.speaker === 'candidate' ? 'mic' : 'system',
          speaker: line.speaker,
          text: trimmed,
          isFinal: line.isFinal,
          confidence: 1,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  const built = buildGeminiPrompt({
    mode: parsed.data.mode,
    userPrompt: parsed.data.prompt,
    systemContext: session.systemContext,
    recentTranscripts: mergedTranscripts,
    hasScreenshot: Boolean(parsed.data.screenshotBase64),
  });

  const cacheKey = AiResponseCache.buildKey({
    userId: state.userId,
    sessionId: session.id,
    mode: parsed.data.mode,
    prompt: parsed.data.prompt,
    transcriptDigest: built.transcriptDigest,
    screenshotBase64: parsed.data.screenshotBase64,
  });

  const cached = responseCache.get(cacheKey);
  if (cached) {
    await rateLimiter.recordCompletion(state.userId, 0, true);
    sendJson(socket, {
      type: 'ai_chunk',
      requestId: msg.requestId,
      delta: cached.responseText,
      model: cached.model,
    });
    const latencyMs = Date.now() - startedAt;
    await telemetryRepo.record({
      sessionId: session.id,
      userId: state.userId,
      eventType: 'ai_query_cached',
      metadata: { mode: parsed.data.mode, model: cached.model },
      latencyMs,
    });
    sendJson(socket, {
      type: 'ai_done',
      requestId: msg.requestId,
      model: cached.model,
      cached: true,
      estimatedTokens: 0,
      latencyMs,
      quota: await rateLimiter.getQuotaStatus(state.userId),
    });
    return;
  }

  const check = await rateLimiter.checkAiRequest(state.userId, built.estimatedInputTokens);
  if (!check.allowed) {
    await telemetryRepo.record({
      sessionId: session.id,
      userId: state.userId,
      eventType: 'ai_query_rate_limited',
      metadata: { code: check.code, reason: check.reason, retryAfterMs: check.retryAfterMs },
    });
    sendJson(socket, {
      type: 'ai_error',
      requestId: msg.requestId,
      code: check.code,
      message: check.reason,
      retryAfterMs: check.retryAfterMs,
      quota: await rateLimiter.getQuotaStatus(state.userId),
    });
    return;
  }

  rateLimiter.recordReservation(state.userId, built.estimatedInputTokens);
  await telemetryRepo.record({
    sessionId: session.id,
    userId: state.userId,
    eventType: 'ai_query_started',
    metadata: {
      mode: parsed.data.mode,
      hasScreenshot: Boolean(parsed.data.screenshotBase64),
      preferDeepModel: parsed.data.preferDeepModel,
    },
  });

  const controller = new AbortController();
  state.activeAiControllers.set(msg.requestId, controller);

  try {
    const result = await streamGeminiResponse({
      systemInstruction: built.systemInstruction,
      userText: built.userText,
      screenshotBase64: parsed.data.screenshotBase64,
      preferDeepModel: parsed.data.preferDeepModel,
      signal: controller.signal,
      onChunk: (delta, model) => {
        sendJson(socket, { type: 'ai_chunk', requestId: msg.requestId, delta, model });
      },
    });

    const totalTokens = built.estimatedInputTokens + result.estimatedOutputTokens;
    await rateLimiter.recordCompletion(state.userId, totalTokens, false);
    responseCache.set(cacheKey, {
      responseText: result.fullText,
      model: result.model,
      estimatedTokens: totalTokens,
    });

    const latencyMs = Date.now() - startedAt;
    await telemetryRepo.record({
      sessionId: session.id,
      userId: state.userId,
      eventType: 'ai_query_completed',
      metadata: {
        mode: parsed.data.mode,
        model: result.model,
        estimatedTokens: totalTokens,
      },
      latencyMs,
    });

    sendJson(socket, {
      type: 'ai_done',
      requestId: msg.requestId,
      model: result.model,
      cached: false,
      estimatedTokens: totalTokens,
      latencyMs,
      quota: await rateLimiter.getQuotaStatus(state.userId),
    });
  } catch (err) {
    const isCancelled = controller.signal.aborted;
    sendJson(socket, {
      type: 'ai_error',
      requestId: msg.requestId,
      code: isCancelled ? 'CANCELLED' : 'PROVIDER_ERROR',
      message: isCancelled
        ? 'AI query cancelled.'
        : err instanceof Error
          ? err.message
          : 'Gemini error',
      quota: await rateLimiter.getQuotaStatus(state.userId),
    });
  } finally {
    state.activeAiControllers.delete(msg.requestId);
  }
}
