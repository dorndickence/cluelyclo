import crypto from 'node:crypto';
import type { BillingPlanId } from '@cluelyclo/shared';
import { config } from '../config.js';

export interface PaystackInitResponse {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  sandboxMode: boolean;
}

export interface PaystackVerifyResponse {
  paid: boolean;
  reference: string;
  planId: BillingPlanId;
  customerCode: string | null;
  subscriptionCode: string | null;
  sandboxMode: boolean;
}

const PAYSTACK_BASE = 'https://api.paystack.co';

// Tracks sandbox references created locally when PAYSTACK_SECRET_KEY is not configured
const sandboxReferences = new Map<string, { userId: string; planId: BillingPlanId }>();

export const paystackClient = {
  isConfigured(): boolean {
    return Boolean(config.paystackSecretKey);
  },

  async initializeTransaction(params: {
    userId: string;
    email: string;
    planId: 'pro' | 'enterprise';
    amountMinor: number;
    planCode?: string;
    callbackUrl?: string;
  }): Promise<PaystackInitResponse> {
    const reference = `cl_${params.planId}_${crypto.randomBytes(8).toString('hex')}`;
    const callbackUrl = params.callbackUrl || `${config.frontendUrl}/billing?reference=${reference}`;

    if (!config.paystackSecretKey) {
      sandboxReferences.set(reference, { userId: params.userId, planId: params.planId });
      return {
        authorizationUrl: `${config.frontendUrl}/billing?reference=${reference}&sandbox=1`,
        accessCode: `sandbox_${reference}`,
        reference,
        sandboxMode: true,
      };
    }

    const body: Record<string, unknown> = {
      email: params.email,
      amount: params.amountMinor,
      currency: config.paystackCurrency,
      reference,
      callback_url: callbackUrl,
      metadata: {
        userId: params.userId,
        planId: params.planId,
      },
    };
    if (params.planCode) {
      body.plan = params.planCode;
    }

    const res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.paystackSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const json = (await res.json()) as {
      status: boolean;
      message?: string;
      data?: { authorization_url: string; access_code: string; reference: string };
    };

    if (!res.ok || !json.status || !json.data) {
      throw new Error(json.message || `Paystack initialization failed (${res.status})`);
    }

    return {
      authorizationUrl: json.data.authorization_url,
      accessCode: json.data.access_code,
      reference: json.data.reference,
      sandboxMode: false,
    };
  },

  async verifyTransaction(reference: string): Promise<PaystackVerifyResponse> {
    if (!config.paystackSecretKey) {
      const local = sandboxReferences.get(reference);
      if (!local) {
        throw new Error('Unknown sandbox Paystack reference');
      }
      sandboxReferences.delete(reference);
      return {
        paid: true,
        reference,
        planId: local.planId,
        customerCode: `CUS_SANDBOX_${local.userId.slice(0, 8)}`,
        subscriptionCode: `SUB_SANDBOX_${reference.slice(-8)}`,
        sandboxMode: true,
      };
    }

    const res = await fetch(`${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${config.paystackSecretKey}` },
    });

    const json = (await res.json()) as {
      status: boolean;
      message?: string;
      data?: {
        status: string;
        reference: string;
        metadata?: { planId?: BillingPlanId };
        customer?: { customer_code?: string };
        plan_object?: { plan_code?: string };
      };
    };

    if (!res.ok || !json.status || !json.data) {
      throw new Error(json.message || `Paystack verification failed (${res.status})`);
    }

    const paid = json.data.status === 'success';
    const planId: BillingPlanId =
      json.data.metadata?.planId === 'enterprise'
        ? 'enterprise'
        : json.data.metadata?.planId === 'pro'
          ? 'pro'
          : 'pro';

    return {
      paid,
      reference: json.data.reference,
      planId,
      customerCode: json.data.customer?.customer_code ?? null,
      subscriptionCode: null,
      sandboxMode: false,
    };
  },

  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean {
    if (!config.paystackWebhookSecret || !signatureHeader) return false;
    const expected = crypto
      .createHmac('sha512', config.paystackWebhookSecret)
      .update(rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(signatureHeader, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  },
};
