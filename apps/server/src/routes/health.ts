import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { getDatabase } from '../db/client.js';
import { paystackClient } from '../billing/paystackClient.js';
import { resendClient } from '../email/resendClient.js';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => {
    const db = getDatabase();
    return {
      ok: true,
      service: 'cluelyclo-server',
      database: {
        driver: db.driver,
        supabaseConfigured: Boolean(config.supabaseUrl),
      },
      providers: {
        geminiConfigured: Boolean(config.geminiApiKey),
        deepgramConfigured: Boolean(config.deepgramApiKey),
        paystackConfigured: paystackClient.isConfigured(),
        resendConfigured: resendClient.isConfigured(),
        supabaseEdgeEmail: Boolean(config.supabaseUseEdgeEmail && config.supabaseUrl),
        geminiFastModel: config.geminiFastModel,
        deepgramModel: config.deepgramModel,
      },
      timestamp: new Date().toISOString(),
    };
  });
}
