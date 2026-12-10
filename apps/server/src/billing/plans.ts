import type { BillingPlan, BillingPlanId } from '@cluelyclo/shared';
import { config } from '../config.js';

export function getBillingPlans(): BillingPlan[] {
  return [
    {
      id: 'free',
      name: 'Free Benchmark',
      description: 'Base anti-cheat evaluation limits for local testing.',
      monthlyPriceMinor: 0,
      currency: config.paystackCurrency,
      rpmLimit: config.aiRpmLimit,
      tpmLimit: config.aiTpmLimit,
      dailyRequestsLimit: config.aiDailyRequestsLimit,
      dailyTokensLimit: config.aiDailyTokensLimit,
      deepgramDailySecondsLimit: config.deepgramDailySecondsLimit,
    },
    {
      id: 'pro',
      name: 'Pro Tester',
      description: 'Higher Gemini RPM/TPM, 1,500 daily queries & 6h Deepgram audio/day.',
      monthlyPriceMinor: 2500000, // e.g. 25,000 NGN or 2,500 USD cents depending on PAYSTACK_CURRENCY
      currency: config.paystackCurrency,
      rpmLimit: 30,
      tpmLimit: 120_000,
      dailyRequestsLimit: 1500,
      dailyTokensLimit: 2_500_000,
      deepgramDailySecondsLimit: 21_600,
    },
    {
      id: 'enterprise',
      name: 'Enterprise QA Team',
      description: 'Maximum throughput for continuous automated anti-cheat test suites.',
      monthlyPriceMinor: 8500000,
      currency: config.paystackCurrency,
      rpmLimit: 60,
      tpmLimit: 300_000,
      dailyRequestsLimit: 10_000,
      dailyTokensLimit: 10_000_000,
      deepgramDailySecondsLimit: 86_400,
    },
  ];
}

export function getPlanById(planId: BillingPlanId): BillingPlan {
  const plans = getBillingPlans();
  return plans.find((p) => p.id === planId) ?? plans[0];
}

export function getPaystackPlanCode(planId: 'pro' | 'enterprise'): string | undefined {
  if (planId === 'pro') return config.paystackProPlanCode || undefined;
  if (planId === 'enterprise') return config.paystackEnterprisePlanCode || undefined;
  return undefined;
}
