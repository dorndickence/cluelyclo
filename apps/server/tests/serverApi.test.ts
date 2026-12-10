import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { closeDatabase } from '../src/db/client.js';
import { config } from '../src/config.js';

describe('Server REST API & Paystack Billing integration', () => {
  let app: FastifyInstance;
  let origPaystackKey = '';
  let origPaystackWebhook = '';
  let origResendKey = '';

  before(async () => {
    const mutableCfg = config as unknown as {
      paystackSecretKey: string;
      paystackWebhookSecret: string;
      resendApiKey: string;
    };
    origPaystackKey = mutableCfg.paystackSecretKey;
    origPaystackWebhook = mutableCfg.paystackWebhookSecret;
    origResendKey = mutableCfg.resendApiKey;

    // Force isolated sandbox mode so automated tests never call external Paystack/Resend APIs
    mutableCfg.paystackSecretKey = '';
    mutableCfg.paystackWebhookSecret = '';
    mutableCfg.resendApiKey = '';

    app = await buildApp({ databasePath: ':memory:', databaseUrl: '', seedDemoUser: true });
  });

  after(async () => {
    const mutableCfg = config as unknown as {
      paystackSecretKey: string;
      paystackWebhookSecret: string;
      resendApiKey: string;
    };
    mutableCfg.paystackSecretKey = origPaystackKey;
    mutableCfg.paystackWebhookSecret = origPaystackWebhook;
    mutableCfg.resendApiKey = origResendKey;

    await app.close();
    await closeDatabase();
  });

  it('reports db driver in health, creates session/telemetry, and upgrades plan via Paystack sandbox', async () => {
    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.json().ok, true);
    assert.equal(healthRes.json().database.driver, 'sqlite');

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@cluelyclo.local', password: 'admin1234' },
    });
    assert.equal(loginRes.statusCode, 200);
    const { token, user } = loginRes.json() as { token: string; user: { id: string } };
    assert.ok(token);

    // Session & telemetry flow
    const createSessionRes = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        title: 'Anti-Cheat Benchmark #1',
        candidateLabel: 'Tester-01',
        systemContext: 'Senior Backend Interview',
      },
    });
    assert.equal(createSessionRes.statusCode, 201);
    const { session } = createSessionRes.json() as { session: { id: string } };

    const telRes = await app.inject({
      method: 'POST',
      url: '/api/telemetry',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        sessionId: session.id,
        eventType: 'overlay_shown',
        metadata: { contentProtection: true },
        latencyMs: 12,
      },
    });
    assert.equal(telRes.statusCode, 201);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/sessions/${session.id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(detailRes.statusCode, 200);
    assert.equal(detailRes.json().metrics.telemetryCount, 2);

    // Paystack billing sandbox initialize + verify upgrades quota limits
    const plansRes = await app.inject({
      method: 'GET',
      url: '/api/billing/plans',
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(plansRes.statusCode, 200);
    assert.equal(plansRes.json().subscription.planId, 'free');

    const initRes = await app.inject({
      method: 'POST',
      url: '/api/billing/initialize',
      headers: { authorization: `Bearer ${token}` },
      payload: { planId: 'pro' },
    });
    assert.equal(initRes.statusCode, 200);
    const { reference } = initRes.json() as { reference: string };
    assert.ok(reference.startsWith('cl_pro_'));

    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/billing/verify',
      headers: { authorization: `Bearer ${token}` },
      payload: { reference },
    });
    assert.equal(verifyRes.statusCode, 200);
    assert.equal(verifyRes.json().subscription.planId, 'pro');
    assert.equal(verifyRes.json().subscription.status, 'active');
    assert.equal(verifyRes.json().quota.rpmLimit, 30);

    // Webhook signature rejection when invalid
    const badWebhook = await app.inject({
      method: 'POST',
      url: '/api/billing/paystack-webhook',
      headers: {
        'content-type': 'application/json',
        'x-paystack-signature': 'bad-sig',
      },
      payload: { event: 'charge.success', data: { metadata: { userId: user.id, planId: 'enterprise' } } },
    });
    assert.equal(badWebhook.statusCode, 401);

    // Valid webhook signature when secret is configured
    const prevSecret = config.paystackWebhookSecret;
    (config as { paystackWebhookSecret: string }).paystackWebhookSecret = 'test-webhook-secret';
    try {
      const bodyStr = JSON.stringify({
        event: 'charge.success',
        data: {
          reference: 'wh_ref_123',
          metadata: { userId: user.id, planId: 'enterprise' },
          customer: { customer_code: 'CUS_WH_1' },
        },
      });
      const sig = crypto
        .createHmac('sha512', 'test-webhook-secret')
        .update(bodyStr)
        .digest('hex');

      const goodWebhook = await app.inject({
        method: 'POST',
        url: '/api/billing/paystack-webhook',
        headers: {
          'content-type': 'application/json',
          'x-paystack-signature': sig,
        },
        payload: bodyStr,
      });
      assert.equal(goodWebhook.statusCode, 200);

      const quotaAfter = await app.inject({
        method: 'GET',
        url: '/api/usage/quota',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(quotaAfter.json().quota.rpmLimit, 60);
    } finally {
      (config as { paystackWebhookSecret: string }).paystackWebhookSecret = prevSecret;
    }
  });

  it('supports Resend email OTP login and rejects reused codes', async () => {
    const reqRes = await app.inject({
      method: 'POST',
      url: '/api/auth/request-otp',
      payload: { email: 'otp-tester@cluelyclo.local' },
    });
    assert.equal(reqRes.statusCode, 200);
    const { sandboxCode } = reqRes.json() as { sandboxCode: string };
    assert.match(sandboxCode, /^\d{6}$/);

    // Wrong code rejected
    const badVerify = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-otp',
      payload: { email: 'otp-tester@cluelyclo.local', code: '000000' },
    });
    assert.equal(badVerify.statusCode, 401);

    // Valid code logs in and creates tester user
    const okVerify = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-otp',
      payload: { email: 'otp-tester@cluelyclo.local', code: sandboxCode },
    });
    assert.equal(okVerify.statusCode, 200);
    const okBody = okVerify.json() as { token: string; user: { email: string; role: string } };
    assert.ok(okBody.token);
    assert.equal(okBody.user.email, 'otp-tester@cluelyclo.local');
    assert.equal(okBody.user.role, 'tester');

    // Reused code rejected
    const replayVerify = await app.inject({
      method: 'POST',
      url: '/api/auth/verify-otp',
      payload: { email: 'otp-tester@cluelyclo.local', code: sandboxCode },
    });
    assert.equal(replayVerify.statusCode, 401);
  });

  it('enforces admin role middleware and supports user/plan/session management', async () => {
    // 1) Register a standard tester account
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'regular-tester@cluelyclo.local', name: 'Regular Tester', password: 'password123' },
    });
    assert.equal(regRes.statusCode, 201);
    const testerAuth = regRes.json() as { token: string; user: { id: string } };

    // Tester creates their own session
    const testerSessionRes = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: { authorization: `Bearer ${testerAuth.token}` },
      payload: { title: 'Tester Run A', candidateLabel: 'Candidate X' },
    });
    assert.equal(testerSessionRes.statusCode, 201);

    // 2) Tester cannot access admin endpoints -> 403
    const forbiddenUsers = await app.inject({
      method: 'GET',
      url: '/api/admin/users',
      headers: { authorization: `Bearer ${testerAuth.token}` },
    });
    assert.equal(forbiddenUsers.statusCode, 403);

    // 3) Admin logs in and manages users, plans, and views all sessions
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@cluelyclo.local', password: 'admin1234' },
    });
    const adminToken = (adminLogin.json() as { token: string }).token;

    const overviewRes = await app.inject({
      method: 'GET',
      url: '/api/admin/overview',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.statusCode, 200);
    assert.ok(overviewRes.json().totalUsers >= 2);

    const allSessionsRes = await app.inject({
      method: 'GET',
      url: '/api/admin/sessions',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(allSessionsRes.statusCode, 200);
    const allSessions = allSessionsRes.json().sessions as Array<{ title: string; ownerEmail: string }>;
    assert.ok(allSessions.some((s) => s.title === 'Tester Run A' && s.ownerEmail === 'regular-tester@cluelyclo.local'));

    // Admin overrides tester plan to enterprise and suspends them
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/admin/users/${testerAuth.user.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { planId: 'enterprise', disabled: true },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().userSummary.planId, 'enterprise');
    assert.equal(patchRes.json().userSummary.user.disabled, true);

    // Suspended tester is blocked from login & API access
    const blockedLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'regular-tester@cluelyclo.local', password: 'password123' },
    });
    assert.equal(blockedLogin.statusCode, 403);

    const blockedMe = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${testerAuth.token}` },
    });
    assert.equal(blockedMe.statusCode, 403);
  });

  it('verifies Supabase JWT tokens and auto-provisions tester user', async () => {
    const mutableCfg = config as unknown as { supabaseJwtSecret: string };
    const prevSbSecret = mutableCfg.supabaseJwtSecret;
    mutableCfg.supabaseJwtSecret = 'supabase-test-jwt-secret';

    try {
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const body = Buffer.from(
        JSON.stringify({
          sub: 'sb-user-uuid-1',
          email: 'sb-tester@cluelyclo.local',
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      ).toString('base64url');
      const sig = crypto
        .createHmac('sha256', 'supabase-test-jwt-secret')
        .update(`${header}.${body}`)
        .digest('base64url');
      const sbToken = `${header}.${body}.${sig}`;

      const meRes = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${sbToken}` },
      });
      assert.equal(meRes.statusCode, 200);
      assert.equal(meRes.json().user.email, 'sb-tester@cluelyclo.local');
      assert.equal(meRes.json().user.role, 'tester');
    } finally {
      mutableCfg.supabaseJwtSecret = prevSbSecret;
    }
  });
});
