import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/middleware.js';
import { rateLimiter } from '../ai/rateLimiter.js';

export async function usageRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/api/usage/quota', async (request) => {
    const quota = await rateLimiter.getQuotaStatus(request.authUser!.sub);
    return { quota };
  });
}
