/// <reference lib="deno.ns" />
import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const edgeSecret = Deno.env.get('SUPABASE_EDGE_SECRET') || '';
  const providedSecret = req.headers.get('x-edge-secret') || '';

  if (edgeSecret && edgeSecret !== providedSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized edge invocation' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY') || '';
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'CluelyClo <onboarding@resend.dev>';

  if (!resendApiKey) {
    return new Response(JSON.stringify({ error: 'RESEND_API_KEY not configured on Supabase Edge' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const { toEmail, code, ttlMinutes } = (await req.json()) as {
    toEmail: string;
    code: string;
    ttlMinutes: number;
  };

  if (!toEmail || !code) {
    return new Response(JSON.stringify({ error: 'toEmail and code are required' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const resendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: `Your CluelyClo Sign-In Code: ${code}`,
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px;">
          <h2 style="margin:0 0 12px;">CluelyClo Sign-In Code</h2>
          <p style="color:#475569;font-size:14px;">Use this one-time code to sign in to CluelyClo:</p>
          <div style="font-size:28px;font-weight:700;letter-spacing:6px;background:#0f172a;color:#f8fafc;padding:14px 20px;border-radius:8px;text-align:center;margin:16px 0;">
            ${code}
          </div>
          <p style="color:#64748b;font-size:12px;">Expires in ${ttlMinutes || 10} minutes.</p>
        </div>
      `,
      text: `Your CluelyClo sign-in code is ${code}. Expires in ${ttlMinutes || 10} minutes.`,
    }),
  });

  const data = await resendRes.json().catch(() => ({}));
  if (!resendRes.ok) {
    return new Response(JSON.stringify({ error: 'Resend API failed', details: data }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ sent: true, id: (data as { id?: string }).id }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
