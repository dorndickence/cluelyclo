import crypto from 'node:crypto';
import type { BillingPlanId, SubscriptionRecord, SubscriptionStatus } from '@cluelyclo/shared';
import { getDatabase } from '../client.js';

interface SubscriptionRow {
  id: string;
  user_id: string;
  plan_id: BillingPlanId;
  status: SubscriptionStatus;
  paystack_customer_code: string | null;
  paystack_subscription_code: string | null;
  paystack_reference: string | null;
  current_period_end: string | null;
  updated_at: string;
}

function mapSub(row: SubscriptionRow): SubscriptionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    planId: row.plan_id,
    status: row.status,
    paystackCustomerCode: row.paystack_customer_code,
    paystackSubscriptionCode: row.paystack_subscription_code,
    paystackReference: row.paystack_reference,
    currentPeriodEnd: row.current_period_end,
    updatedAt: row.updated_at,
  };
}

export const subscriptionsRepo = {
  async getOrCreateForUser(userId: string): Promise<SubscriptionRecord> {
    const db = getDatabase();
    const existing = await db.queryOne<SubscriptionRow>(
      'SELECT * FROM subscriptions WHERE user_id = ?',
      [userId]
    );
    if (existing) return mapSub(existing);

    const id = crypto.randomUUID();
    const updatedAt = new Date().toISOString();
    await db.execute(
      `INSERT INTO subscriptions (id, user_id, plan_id, status, updated_at)
       VALUES (?, ?, 'free', 'free', ?)
       ON CONFLICT (user_id) DO NOTHING`,
      [id, userId, updatedAt]
    );

    const created = await db.queryOne<SubscriptionRow>(
      'SELECT * FROM subscriptions WHERE user_id = ?',
      [userId]
    );
    return mapSub(created!);
  },

  async upsertPlan(params: {
    userId: string;
    planId: BillingPlanId;
    status: SubscriptionStatus;
    paystackCustomerCode?: string | null;
    paystackSubscriptionCode?: string | null;
    paystackReference?: string | null;
    currentPeriodEnd?: string | null;
  }): Promise<SubscriptionRecord> {
    const existing = await this.getOrCreateForUser(params.userId);
    const db = getDatabase();
    const updatedAt = new Date().toISOString();

    await db.execute(
      `UPDATE subscriptions
       SET plan_id = ?,
           status = ?,
           paystack_customer_code = COALESCE(?, paystack_customer_code),
           paystack_subscription_code = COALESCE(?, paystack_subscription_code),
           paystack_reference = COALESCE(?, paystack_reference),
           current_period_end = COALESCE(?, current_period_end),
           updated_at = ?
       WHERE user_id = ?`,
      [
        params.planId,
        params.status,
        params.paystackCustomerCode ?? null,
        params.paystackSubscriptionCode ?? null,
        params.paystackReference ?? null,
        params.currentPeriodEnd ?? null,
        updatedAt,
        params.userId,
      ]
    );

    const updated = await db.queryOne<SubscriptionRow>(
      'SELECT * FROM subscriptions WHERE user_id = ?',
      [params.userId]
    );
    return updated ? mapSub(updated) : existing;
  },

  async findByPaystackSubscriptionCode(code: string): Promise<SubscriptionRecord | null> {
    const db = getDatabase();
    const row = await db.queryOne<SubscriptionRow>(
      'SELECT * FROM subscriptions WHERE paystack_subscription_code = ?',
      [code]
    );
    return row ? mapSub(row) : null;
  },
};
