import type { FastifyInstance } from 'fastify';
import {
  initializePaystackSchema,
  verifyPaystackSchema,
  type BillingPlanId,
} from '@cluelyclo/shared';
import { requireAuth } from '../auth/middleware.js';
import { getBillingPlans, getPaystackPlanCode, getPlanById } from '../billing/plans.js';
import { paystackClient } from '../billing/paystackClient.js';
import { subscriptionsRepo } from '../db/repositories/subscriptionsRepo.js';
import { rateLimiter } from '../ai/rateLimiter.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawBodyBuffer?: Buffer;
  }
}

export async function billingRoutes(app: FastifyInstance): Promise<void> {
  // Capture raw JSON bytes for Paystack HMAC-SHA512 webhook verification
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (request, body: Buffer, done) => {
      request.rawBodyBuffer = body;
      try {
        const text = body.toString('utf8');
        const json = text ? JSON.parse(text) : {};
        done(null, json);
      } catch (err) {
        done(err as Error, undefined);
      }
    }
  );

  app.get('/api/billing/plans', { preHandler: requireAuth }, async (request) => {
    const subscription = await subscriptionsRepo.getOrCreateForUser(request.authUser!.sub);
    return {
      plans: getBillingPlans(),
      subscription,
      paystackConfigured: paystackClient.isConfigured(),
    };
  });

  app.post('/api/billing/initialize', { preHandler: requireAuth }, async (request, reply) => {
    const parsed = initializePaystackSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    const plan = getPlanById(parsed.data.planId);
    const result = await paystackClient.initializeTransaction({
      userId: request.authUser!.sub,
      email: request.authUser!.email,
      planId: parsed.data.planId,
      amountMinor: plan.monthlyPriceMinor,
      planCode: getPaystackPlanCode(parsed.data.planId),
      callbackUrl: parsed.data.callbackUrl,
    });

    return reply.send(result);
  });

  app.post('/api/billing/verify', { preHandler: requireAuth }, async (request, reply) => {
    const parsed = verifyPaystackSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }

    try {
      const verified = await paystackClient.verifyTransaction(parsed.data.reference);
      if (!verified.paid) {
        return reply.code(402).send({ error: 'Transaction not completed on Paystack' });
      }

      const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const subscription = await subscriptionsRepo.upsertPlan({
        userId: request.authUser!.sub,
        planId: verified.planId,
        status: 'active',
        paystackCustomerCode: verified.customerCode,
        paystackSubscriptionCode: verified.subscriptionCode,
        paystackReference: verified.reference,
        currentPeriodEnd: periodEnd,
      });

      const quota = await rateLimiter.getQuotaStatus(request.authUser!.sub);
      return reply.send({ subscription, quota, sandboxMode: verified.sandboxMode });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Verification failed',
      });
    }
  });

  app.post('/api/billing/paystack-webhook', async (request, reply) => {
    const signature = request.headers['x-paystack-signature'];
    const sigValue = Array.isArray(signature) ? signature[0] : signature;
    const rawBuf = request.rawBodyBuffer ?? Buffer.from(JSON.stringify(request.body ?? {}));

    if (!paystackClient.verifyWebhookSignature(rawBuf, sigValue)) {
      return reply.code(401).send({ error: 'Invalid Paystack webhook signature' });
    }

    const payload = (request.body ?? {}) as {
      event?: string;
      data?: {
        reference?: string;
        subscription_code?: string;
        customer?: { customer_code?: string };
        metadata?: { userId?: string; planId?: BillingPlanId };
      };
    };

    const event = payload.event || '';
    const data = payload.data ?? {};

    if (event === 'charge.success' || event === 'subscription.create') {
      const userId = data.metadata?.userId;
      const planId: BillingPlanId =
        data.metadata?.planId === 'enterprise' ? 'enterprise' : 'pro';

      if (userId) {
        const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        await subscriptionsRepo.upsertPlan({
          userId,
          planId,
          status: 'active',
          paystackCustomerCode: data.customer?.customer_code ?? null,
          paystackSubscriptionCode: data.subscription_code ?? null,
          paystackReference: data.reference ?? null,
          currentPeriodEnd: periodEnd,
        });
      }
    } else if (event === 'subscription.disable' || event === 'subscription.not_renew') {
      if (data.subscription_code) {
        const existing = await subscriptionsRepo.findByPaystackSubscriptionCode(
          data.subscription_code
        );
        if (existing) {
          await subscriptionsRepo.upsertPlan({
            userId: existing.userId,
            planId: 'free',
            status: 'cancelled',
          });
        }
      }
    } else if (event === 'invoice.payment_failed') {
      if (data.subscription_code) {
        const existing = await subscriptionsRepo.findByPaystackSubscriptionCode(
          data.subscription_code
        );
        if (existing) {
          await subscriptionsRepo.upsertPlan({
            userId: existing.userId,
            planId: existing.planId,
            status: 'past_due',
          });
        }
      }
    }

    return reply.send({ received: true });
  });
}
