import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { config } from './config.js';
import { initDatabase } from './db/client.js';
import { runMigrations } from './db/schema.js';
import { usersRepo } from './db/repositories/usersRepo.js';
import { hashPassword } from './auth/password.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { sessionRoutes } from './routes/sessions.js';
import { telemetryRoutes } from './routes/telemetry.js';
import { usageRoutes } from './routes/usage.js';
import { billingRoutes } from './routes/billing.js';
import { adminRoutes } from './routes/admin.js';
import { registerWebSocketServer } from './ws/socketServer.js';

export interface BuildAppOptions {
  databasePath?: string;
  databaseUrl?: string;
  dbSsl?: boolean;
  seedDemoUser?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const db = await initDatabase({
    databasePath: options.databasePath ?? config.databasePath,
    databaseUrl: options.databaseUrl ?? config.databaseUrl,
    dbSsl: options.dbSsl ?? config.dbSsl,
  });
  await runMigrations(db);

  const shouldSeed = options.seedDemoUser ?? config.autoSeedDemoUser;
  if (shouldSeed && (await usersRepo.count()) === 0) {
    await usersRepo.create({
      email: 'admin@cluelyclo.local',
      name: 'Anti-Cheat Test Admin',
      passwordHash: hashPassword('admin1234'),
      role: 'admin',
    });
  }

  const app = Fastify({ logger: false });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });
  await app.register(websocket, {
    options: { maxPayload: 10 * 1024 * 1024 },
  });

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(sessionRoutes);
  await app.register(telemetryRoutes);
  await app.register(usageRoutes);
  await app.register(billingRoutes);
  await app.register(adminRoutes);
  await app.register(registerWebSocketServer);

  return app;
}
