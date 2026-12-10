import type { FastifyInstance } from 'fastify';
import { createTelemetrySchema } from '@cluelyclo/shared';
import { requireAuth } from '../auth/middleware.js';
import { sessionsRepo } from '../db/repositories/sessionsRepo.js';
import { telemetryRepo } from '../db/repositories/telemetryRepo.js';

export async function telemetryRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.post('/api/telemetry', async (request, reply) => {
    const parsed = createTelemetrySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const session = await sessionsRepo.findByIdForUser(
      parsed.data.sessionId,
      request.authUser!.sub
    );
    if (!session) return reply.code(404).send({ error: 'Session not found' });

    const event = await telemetryRepo.record({
      sessionId: parsed.data.sessionId,
      userId: request.authUser!.sub,
      eventType: parsed.data.eventType,
      metadata: parsed.data.metadata,
      latencyMs: parsed.data.latencyMs,
    });

    return reply.code(201).send({ event });
  });

  app.get('/api/telemetry/:sessionId', async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };
    const session = await sessionsRepo.findByIdForUser(sessionId, request.authUser!.sub);
    if (!session) return reply.code(404).send({ error: 'Session not found' });

    const events = await telemetryRepo.listBySession(sessionId);
    return { events };
  });
}
