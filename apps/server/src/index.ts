import { buildApp } from './app.js';
import { config } from './config.js';
import { closeDatabase, getDatabase } from './db/client.js';

async function main(): Promise<void> {
  const app = await buildApp();
  const db = getDatabase();

  await app.listen({ port: config.port, host: config.host });
  console.log(`[cluelyclo-server] listening on http://${config.host}:${config.port}`);
  console.log(
    `[cluelyclo-server] DB=${db.driver} | Gemini=${Boolean(config.geminiApiKey)} | Deepgram=${Boolean(config.deepgramApiKey)} | Paystack=${Boolean(config.paystackSecretKey)}`
  );

  const shutdown = async () => {
    await app.close();
    await closeDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[cluelyclo-server] failed to start:', err);
  process.exit(1);
});
