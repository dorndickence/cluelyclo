import type { FastifyInstance } from 'fastify';
import {
  createSessionSchema,
  updateSessionSchema,
  type SessionSummaryMetrics,
} from '@cluelyclo/shared';
import { requireAuth } from '../auth/middleware.js';
import { sessionsRepo } from '../db/repositories/sessionsRepo.js';
import { transcriptsRepo } from '../db/repositories/transcriptsRepo.js';
import { telemetryRepo } from '../db/repositories/telemetryRepo.js';

export async function sessionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/api/sessions', async (request) => {
    const sessions = await sessionsRepo.listByUser(request.authUser!.sub);
    return { sessions };
  });

  app.post('/api/sessions', async (request, reply) => {
    const parsed = createSessionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const session = await sessionsRepo.create({
      userId: request.authUser!.sub,
      title: parsed.data.title,
      candidateLabel: parsed.data.candidateLabel,
      systemContext: parsed.data.systemContext,
    });

    await telemetryRepo.record({
      sessionId: session.id,
      userId: request.authUser!.sub,
      eventType: 'session_started',
      metadata: { title: session.title },
    });

    return reply.code(201).send({ session });
  });

  app.get('/api/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const isAdmin = request.authUser!.role === 'admin';
    const session = isAdmin
      ? await sessionsRepo.findByIdAny(id)
      : await sessionsRepo.findByIdForUser(id, request.authUser!.sub);
    if (!session) return reply.code(404).send({ error: 'Session not found' });

    const [transcripts, telemetry, grouped] = await Promise.all([
      transcriptsRepo.listBySession(id),
      telemetryRepo.listBySession(id),
      telemetryRepo.countBySessionGrouped(id),
    ]);

    const totalTokensUsed = telemetry.reduce((acc, ev) => {
      const tokens =
        typeof ev.metadata?.estimatedTokens === 'number' ? ev.metadata.estimatedTokens : 0;
      return acc + tokens;
    }, 0);

    const metrics: SessionSummaryMetrics = {
      session,
      transcriptCount: transcripts.length,
      telemetryCount: telemetry.length,
      aiQueriesCount: (grouped.ai_query_completed ?? 0) + (grouped.ai_query_cached ?? 0),
      cacheHitsCount: grouped.ai_query_cached ?? 0,
      screenshotsCount: grouped.screenshot_captured ?? 0,
      rateLimitedCount: grouped.ai_query_rate_limited ?? 0,
      totalTokensUsed,
    };

    return { session, transcripts, telemetry, metrics };
  });

  app.patch('/api/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateSessionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const existing =
      request.authUser!.role === 'admin'
        ? await sessionsRepo.findByIdAny(id)
        : await sessionsRepo.findByIdForUser(id, request.authUser!.sub);
    if (!existing) return reply.code(404).send({ error: 'Session not found' });

    const updated = await sessionsRepo.update(id, existing.userId, parsed.data);
    if (!updated) return reply.code(404).send({ error: 'Session not found' });

    if (parsed.data.status === 'ended') {
      await telemetryRepo.record({
        sessionId: id,
        userId: request.authUser!.sub,
        eventType: 'session_ended',
        metadata: { detectedByAnticheat: updated.detectedByAnticheat },
      });
    }

    return { session: updated };
  });

  app.post('/api/sessions/:id/transcript-demo', async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = await sessionsRepo.findByIdForUser(id, request.authUser!.sub);
    if (!session) return reply.code(404).send({ error: 'Session not found' });

    const body = (request.body ?? {}) as { text?: string; speaker?: 'interviewer' | 'candidate' };
    const text = (body.text || '').trim();
    if (!text) return reply.code(400).send({ error: 'text is required' });

    const speaker = body.speaker === 'candidate' ? 'candidate' : 'interviewer';
    const entry = await transcriptsRepo.insert({
      sessionId: id,
      channel: speaker === 'candidate' ? 'mic' : 'system',
      speaker,
      text,
      isFinal: true,
      confidence: 1.0,
    });

    return reply.code(201).send({ entry });
  });
}
