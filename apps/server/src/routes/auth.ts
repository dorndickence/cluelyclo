import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  loginSchema,
  registerSchema,
  requestEmailOtpSchema,
  verifyEmailOtpSchema,
} from '@cluelyclo/shared';
import { config } from '../config.js';
import { usersRepo } from '../db/repositories/usersRepo.js';
import { otpsRepo } from '../db/repositories/otpsRepo.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { signJwt } from '../auth/jwt.js';
import { requireAuth } from '../auth/middleware.js';
import { resendClient } from '../email/resendClient.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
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
      role: 'tester',
    });

    const token = signJwt({ sub: user.id, email: user.email, role: user.role });
    return reply.code(201).send({ user, token });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const found = await usersRepo.findByEmail(parsed.data.email);
    if (!found || !verifyPassword(parsed.data.password, found.password_hash)) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }
    if (found.publicUser.disabled) {
      return reply.code(403).send({ error: 'Account is disabled by an administrator' });
    }

    const token = signJwt({
      sub: found.publicUser.id,
      email: found.publicUser.email,
      role: found.publicUser.role,
    });
    return reply.send({ user: found.publicUser, token });
  });

  app.post('/api/auth/request-otp', async (request, reply) => {
    const parsed = requestEmailOtpSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid email address', details: parsed.error.flatten() });
    }

    const code = await otpsRepo.issueCode(parsed.data.email, config.otpTtlMinutes);
    try {
      const result = await resendClient.sendLoginOtp({
        toEmail: parsed.data.email,
        code,
        ttlMinutes: config.otpTtlMinutes,
      });

      return reply.send({
        ok: true,
        sandboxMode: result.sandboxMode,
        // Only expose preview code in local sandbox mode when RESEND_API_KEY is unset
        ...(result.sandboxMode ? { sandboxCode: code } : {}),
        message: result.sandboxMode
          ? 'Resend sandbox mode: use the preview code or check server console.'
          : 'Sign-in code sent via Resend.',
      });
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'Failed to send email via Resend',
      });
    }
  });

  app.post('/api/auth/verify-otp', async (request, reply) => {
    const parsed = verifyEmailOtpSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid code format', details: parsed.error.flatten() });
    }

    const valid = await otpsRepo.verifyAndConsume(parsed.data.email, parsed.data.code);
    if (!valid) {
      return reply.code(401).send({ error: 'Invalid or expired email code' });
    }

    let found = await usersRepo.findByEmail(parsed.data.email);
    if (found?.publicUser.disabled) {
      return reply.code(403).send({ error: 'Account is disabled by an administrator' });
    }
    let user = found?.publicUser;
    if (!user) {
      const derivedName =
        parsed.data.name?.trim() || parsed.data.email.split('@')[0] || 'Tester';
      user = await usersRepo.create({
        email: parsed.data.email,
        name: derivedName,
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        role: 'tester',
      });
    }

    const token = signJwt({ sub: user.id, email: user.email, role: user.role });
    return reply.send({ user, token });
  });

  app.get('/api/auth/me', { preHandler: requireAuth }, async (request, reply) => {
    const user = await usersRepo.findById(request.authUser!.sub);
    if (!user) return reply.code(404).send({ error: 'User not found' });
    return { user };
  });
}
