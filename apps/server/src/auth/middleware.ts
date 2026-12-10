import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifyJwt, type JwtPayload } from './jwt.js';
import { verifySupabaseAccessToken } from './supabaseAuth.js';
import { hashPassword } from './password.js';
import { usersRepo } from '../db/repositories/usersRepo.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: JwtPayload;
  }
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = extractBearerToken(request.headers.authorization);
  if (!token) {
    await reply.code(401).send({ error: 'Missing Authorization Bearer token' });
    return;
  }

  let payload = verifyJwt(token);
  let fromSupabase = false;

  if (!payload) {
    payload = await verifySupabaseAccessToken(token);
    fromSupabase = Boolean(payload);
  }

  if (!payload) {
    await reply.code(401).send({ error: 'Invalid or expired token' });
    return;
  }

  let currentUser = await usersRepo.findById(payload.sub);
  if (!currentUser && fromSupabase) {
    const byEmail = await usersRepo.findByEmail(payload.email);
    currentUser =
      byEmail?.publicUser ??
      (await usersRepo.create({
        email: payload.email,
        name: payload.email.split('@')[0] || 'Supabase Tester',
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        role: 'tester',
      }));
  }

  if (!currentUser || currentUser.disabled) {
    await reply.code(403).send({ error: 'Account is disabled or no longer exists' });
    return;
  }

  request.authUser = {
    ...payload,
    sub: currentUser.id,
    role: currentUser.role,
  };
}

export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);
  if (reply.sent) return;

  if (request.authUser?.role !== 'admin') {
    await reply.code(403).send({ error: 'Admin privileges required' });
    return;
  }
}
