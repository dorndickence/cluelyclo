import type { FastifyInstance } from 'fastify';
import { adminCreateUserSchema, adminUpdateUserSchema } from '@cluelyclo/shared';
import { requireAdmin } from '../auth/middleware.js';
import { hashPassword } from '../auth/password.js';
import { getDatabase } from '../db/client.js';
import { usersRepo } from '../db/repositories/usersRepo.js';
import { sessionsRepo } from '../db/repositories/sessionsRepo.js';
import { subscriptionsRepo } from '../db/repositories/subscriptionsRepo.js';
import { todayDateKey } from '../db/repositories/usageRepo.js';

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAdmin);

  app.get('/api/admin/overview', async () => {
    const db = getDatabase();
    const today = todayDateKey();

    const [usersCountRow, sessionsCountRow, activeSessionsRow, telemetryCountRow, todayUsageRow] =
      await Promise.all([
        db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM users'),
        db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM sessions'),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM sessions WHERE status = 'active'"
        ),
        db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM telemetry_events'),
        db.queryOne<{ reqs: number | string | null; toks: number | string | null }>(
          'SELECT COALESCE(SUM(ai_requests), 0) AS reqs, COALESCE(SUM(ai_tokens), 0) AS toks FROM daily_usage WHERE usage_date = ?',
          [today]
        ),
      ]);

    return {
      databaseDriver: db.driver,
      totalUsers: Number(usersCountRow?.cnt ?? 0),
      totalSessions: Number(sessionsCountRow?.cnt ?? 0),
      activeSessions: Number(activeSessionsRow?.cnt ?? 0),
      totalTelemetryEvents: Number(telemetryCountRow?.cnt ?? 0),
      aiRequestsToday: Number(todayUsageRow?.reqs ?? 0),
      aiTokensToday: Number(todayUsageRow?.toks ?? 0),
    };
  });

  app.get('/api/admin/users', async () => {
    const users = await usersRepo.listAllWithUsage();
    return { users };
  });

  app.post('/api/admin/users', async (request, reply) => {
    const parsed = adminCreateUserSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const existing = await usersRepo.findByEmail(parsed.data.email);
    if (existing) {
      return reply.code(409).send({ error: 'Email already registered' });
    }

    const user = await usersRepo.create({
      email: parsed.data.email,
      name: parsed.data.name,
      passwordHash: hashPassword(parsed.data.password),
      role: parsed.data.role,
    });

    return reply.code(201).send({ user });
  });

  app.patch('/api/admin/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = adminUpdateUserSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    if (id === request.authUser!.sub && parsed.data.disabled === true) {
      return reply.code(400).send({ error: 'You cannot disable your own active admin account' });
    }

    const existing = await usersRepo.findById(id);
    if (!existing) {
      return reply.code(404).send({ error: 'User not found' });
    }

    if (parsed.data.role !== undefined || parsed.data.disabled !== undefined) {
      await usersRepo.updateRoleAndStatus(id, {
        role: parsed.data.role,
        disabled: parsed.data.disabled,
      });
    }

    if (parsed.data.planId !== undefined || parsed.data.subscriptionStatus !== undefined) {
      const currentSub = await subscriptionsRepo.getOrCreateForUser(id);
      const nextPlan = parsed.data.planId ?? currentSub.planId;
      const nextStatus =
        parsed.data.subscriptionStatus ?? (nextPlan === 'free' ? 'free' : 'active');
      await subscriptionsRepo.upsertPlan({
        userId: id,
        planId: nextPlan,
        status: nextStatus,
      });
    }

    const all = await usersRepo.listAllWithUsage();
    const updatedSummary = all.find((u) => u.user.id === id) ?? null;
    return { userSummary: updatedSummary };
  });

  app.delete('/api/admin/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (id === request.authUser!.sub) {
      return reply.code(400).send({ error: 'You cannot delete your own active admin account' });
    }

    const deleted = await usersRepo.deleteById(id);
    if (!deleted) {
      return reply.code(404).send({ error: 'User not found' });
    }
    return { deleted: true };
  });

  app.get('/api/admin/sessions', async () => {
    const sessions = await sessionsRepo.listAllWithOwners();
    return { sessions };
  });
}
