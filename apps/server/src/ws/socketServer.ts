import type { FastifyInstance } from 'fastify';
import { verifyJwt } from '../auth/jwt.js';
import { verifySupabaseAccessToken } from '../auth/supabaseAuth.js';
import { usersRepo } from '../db/repositories/usersRepo.js';
import { rateLimiter } from '../ai/rateLimiter.js';
import { deepgramManager } from '../ai/deepgramProxy.js';
import { handleWsMessage, type WsConnectionState } from './handlers.js';

export async function registerWebSocketServer(app: FastifyInstance): Promise<void> {
  app.get('/ws', { websocket: true }, (socket, request) => {
    const url = new URL(request.url, 'http://localhost');
    const token = url.searchParams.get('token');
    let payload = token ? verifyJwt(token) : null;

    const finalizeConnection = (userId: string) => {
      const state: WsConnectionState = {
        userId,
        activeAiControllers: new Map(),
        activeSessions: new Set(),
      };

      socket.on('message', (data: unknown) => {
        const text =
          typeof data === 'string'
            ? data
            : Buffer.isBuffer(data)
              ? data.toString('utf8')
              : String(data);
        void handleWsMessage(socket, state, text);
      });

      socket.on('close', () => {
        for (const ctrl of state.activeAiControllers.values()) {
          ctrl.abort();
        }
        state.activeAiControllers.clear();
        for (const sessionId of state.activeSessions) {
          deepgramManager.stopAllForSession(sessionId);
        }
      });

      void rateLimiter
        .getQuotaStatus(userId)
        .then((quota) => {
          if (socket.readyState === socket.OPEN) {
            socket.send(
              JSON.stringify({
                type: 'connected',
                userId,
                quota,
              })
            );
          }
        })
        .catch(() => {
          // Ignore send errors if socket already closed
        });
    };

    if (payload) {
      finalizeConnection(payload.sub);
      return;
    }

    if (!token) {
      socket.close(4001, 'Unauthorized');
      return;
    }

    // Fallback: verify Supabase Auth JWT
    void (async () => {
      const sbPayload = await verifySupabaseAccessToken(token);
      if (!sbPayload) {
        socket.close(4001, 'Unauthorized');
        return;
      }
      const existing =
        (await usersRepo.findById(sbPayload.sub)) ??
        (await usersRepo.findByEmail(sbPayload.email))?.publicUser;
      if (!existing || existing.disabled) {
        socket.close(4003, 'Forbidden');
        return;
      }
      finalizeConnection(existing.id);
    })();
  });
}
