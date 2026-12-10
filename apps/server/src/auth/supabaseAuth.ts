import crypto from 'node:crypto';
import type { JwtPayload } from './jwt.js';
import { config } from '../config.js';

/**
 * Verifies a Supabase Auth JWT (HS256 using SUPABASE_JWT_SECRET, or via Supabase /auth/v1/user)
 * so Supabase-authenticated users can also call the AWS Fastify/WebSocket server directly.
 */
export async function verifySupabaseAccessToken(token: string): Promise<JwtPayload | null> {
  if (config.supabaseJwtSecret) {
    const parts = token.split('.');
    if (parts.length === 3) {
      const [header, body, sig] = parts;
      const expected = crypto
        .createHmac('sha256', config.supabaseJwtSecret)
        .update(`${header}.${body}`)
        .digest('base64url');

      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
        try {
          const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
            sub?: string;
            email?: string;
            exp?: number;
          };
          if (decoded.sub && decoded.email && (!decoded.exp || decoded.exp >= Date.now() / 1000)) {
            return {
              sub: decoded.sub,
              email: decoded.email,
              role: 'tester',
              exp: decoded.exp ?? Math.floor(Date.now() / 1000) + 3600,
            };
          }
        } catch {
          return null;
        }
      }
    }
  }

  if (config.supabaseUrl && config.supabaseAnonKey) {
    try {
      const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) return null;
      const user = (await res.json()) as { id?: string; email?: string };
      if (!user.id || !user.email) return null;
      return {
        sub: user.id,
        email: user.email,
        role: 'tester',
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
    } catch {
      return null;
    }
  }

  return null;
}
