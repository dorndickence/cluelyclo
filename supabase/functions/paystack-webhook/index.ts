/// <reference lib="deno.ns" />
import { corsHeaders } from '../_shared/cors.ts';

async function verifyPaystackHmac(rawBody: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const sigBytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expectedHex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i += 1) {
    diff |= expectedHex.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return diff === 0;
}

async function supabaseRestPatch(
  supabaseUrl: string,
  serviceRoleKey: string,
  filterQuery: string,
  payload: Record<string, unknown>
): Promise<Response> {
  return fetch(`${supabaseUrl}/rest/v1/subscriptions?${filterQuery}`, {
    method: 'PATCH',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(payload),
  });
}

async function supabaseRestUpsertSubscription(
  supabaseUrl: string,
  serviceRoleKey: string,
  payload: Record<string, unknown>
): Promise<Response> {
  return fetch(`${supabaseUrl}/rest/v1/subscriptions?on_conflict=user_id`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(payload),
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const webhookSecret =
    Deno.env.get('PAYSTACK_WEBHOOK_SECRET') || Deno.env.get('PAYSTACK_SECRET_KEY') || '';
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

  if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: 'Missing Paystack or Supabase environment secrets' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-paystack-signature') || '';
  const valid = await verifyPaystackHmac(rawBody, signature, webhookSecret);

  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid Paystack webhook signature' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    data?: {
      reference?: string;
      subscription_code?: string;
      customer?: { customer_code?: string };
      metadata?: { userId?: string; planId?: string };
    };
  };

  const event = payload.event || '';
  const data = payload.data ?? {};
  const updatedAt = new Date().toISOString();

  if (event === 'charge.success' || event === 'subscription.create') {
    const userId = data.metadata?.userId;
    if (userId) {
      const planId = data.metadata?.planId === 'enterprise' ? 'enterprise' : 'pro';
      const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await supabaseRestUpsertSubscription(supabaseUrl, serviceRoleKey, {
        id: crypto.randomUUID(),
        user_id: userId,
        plan_id: planId,
        status: 'active',
        paystack_customer_code: data.customer?.customer_code ?? null,
        paystack_subscription_code: data.subscription_code ?? null,
        paystack_reference: data.reference ?? null,
        current_period_end: periodEnd,
        updated_at: updatedAt,
      });
    }
  } else if (event === 'subscription.disable' || event === 'subscription.not_renew') {
    if (data.subscription_code) {
      await supabaseRestPatch(
        supabaseUrl,
        serviceRoleKey,
        `paystack_subscription_code=eq.${encodeURIComponent(data.subscription_code)}`,
        { plan_id: 'free', status: 'cancelled', updated_at: updatedAt }
      );
    }
  } else if (event === 'invoice.payment_failed') {
    if (data.subscription_code) {
      await supabaseRestPatch(
        supabaseUrl,
        serviceRoleKey,
        `paystack_subscription_code=eq.${encodeURIComponent(data.subscription_code)}`,
        { status: 'past_due', updated_at: updatedAt }
      );
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
