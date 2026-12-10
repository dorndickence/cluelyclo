'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, CreditCard } from 'lucide-react';
import type { BillingPlan, PublicUser, SubscriptionRecord } from '@cluelyclo/shared';
import { getStoredToken, webApi } from '@/lib/api';
import { Navbar } from '@/components/Navbar';

function BillingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const referenceParam = searchParams.get('reference');

  const [user, setUser] = useState<PublicUser | null>(null);
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [paystackConfigured, setPaystackConfigured] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    const res = await webApi.getBillingPlans();
    setPlans(res.plans);
    setSubscription(res.subscription);
    setPaystackConfigured(res.paystackConfigured);
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      router.push('/login');
      return;
    }

    void (async () => {
      try {
        const me = await webApi.me();
        setUser(me);

        if (referenceParam) {
          const verified = await webApi.verifyPaystack(referenceParam);
          setStatusMessage(
            `Activated ${verified.subscription.planId.toUpperCase()} plan${
              verified.sandboxMode ? ' (Paystack Sandbox Mode)' : ''
            }. RPM limit is now ${verified.quota.rpmLimit}.`
          );
          router.replace('/billing');
        }

        await loadBilling();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load billing');
      }
    })();
  }, [loadBilling, referenceParam, router]);

  async function handleUpgrade(planId: 'pro' | 'enterprise') {
    setBusyPlan(planId);
    setError(null);
    try {
      const init = await webApi.initializePaystack(planId);
      if (init.sandboxMode) {
        const verified = await webApi.verifyPaystack(init.reference);
        setStatusMessage(
          `Sandbox checkout completed for ${verified.subscription.planId.toUpperCase()} plan. RPM limit is now ${verified.quota.rpmLimit}.`
        );
        await loadBilling();
      } else {
        window.location.href = init.authorizationUrl;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusyPlan(null);
    }
  }

  return (
    <>
      <Navbar userEmail={user?.email} userRole={user?.role} />
      <main className="container" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link href="/" className="btn">
            <ArrowLeft size={14} />
            Back to Dashboard
          </Link>

          <span className={`pill ${paystackConfigured ? 'pill-green' : 'pill-amber'}`}>
            {paystackConfigured ? 'Paystack Live Keys Active' : 'Paystack Sandbox Mode'}
          </span>
        </div>

        {statusMessage && (
          <div className="card" style={{ borderColor: 'rgba(16, 185, 129, 0.5)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <CheckCircle2 size={18} color="#34d399" />
            <span>{statusMessage}</span>
          </div>
        )}

        {error && <div className="pill pill-red">{error}</div>}

        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Current Subscription</h2>
          {subscription ? (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="pill pill-blue">Plan: {subscription.planId.toUpperCase()}</span>
              <span className="pill pill-green">Status: {subscription.status}</span>
              {subscription.currentPeriodEnd && (
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Renews / Valid until {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
                </span>
              )}
            </div>
          ) : (
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>Loading...</span>
          )}
        </div>

        <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {plans.map((plan) => {
            const isCurrent = subscription?.planId === plan.id && subscription?.status !== 'cancelled';
            return (
              <div key={plan.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>{plan.name}</h3>
                    {isCurrent && <span className="pill pill-green">Current</span>}
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>{plan.description}</p>
                  <div style={{ fontSize: 22, fontWeight: 700, margin: '10px 0' }}>
                    {plan.monthlyPriceMinor === 0
                      ? 'Free'
                      : `${plan.currency} ${(plan.monthlyPriceMinor / 100).toLocaleString()} / mo`}
                  </div>
                  <ul style={{ paddingLeft: 18, margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.8 }}>
                    <li>{plan.rpmLimit} Gemini requests / min</li>
                    <li>{plan.tpmLimit.toLocaleString()} tokens / min</li>
                    <li>{plan.dailyRequestsLimit.toLocaleString()} AI queries / day</li>
                    <li>{Math.round(plan.deepgramDailySecondsLimit / 3600)}h Deepgram audio / day</li>
                  </ul>
                </div>

                {plan.id !== 'free' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isCurrent || busyPlan === plan.id}
                    onClick={() => void handleUpgrade(plan.id as 'pro' | 'enterprise')}
                  >
                    <CreditCard size={14} />
                    {busyPlan === plan.id
                      ? 'Starting Paystack...'
                      : isCurrent
                        ? 'Active Plan'
                        : `Upgrade to ${plan.name}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </>
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={<main className="container">Loading Paystack billing...</main>}>
      <BillingContent />
    </Suspense>
  );
}
