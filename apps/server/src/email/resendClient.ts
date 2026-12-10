import { config } from '../config.js';

export interface SendOtpEmailResult {
  sent: boolean;
  sandboxMode: boolean;
  via?: 'supabase_edge' | 'resend_direct' | 'sandbox';
  emailId?: string;
}

/**
 * Sends login OTP codes either via the `send-otp` Supabase Edge Function
 * (when SUPABASE_URL + SUPABASE_USE_EDGE_EMAIL=true) or directly via Resend REST API.
 * Falls back to console sandbox logging when neither is configured.
 */
export const resendClient = {
  isConfigured(): boolean {
    return Boolean(
      config.resendApiKey || (config.supabaseUseEdgeEmail && config.supabaseUrl)
    );
  },

  async sendLoginOtp(params: {
    toEmail: string;
    code: string;
    ttlMinutes: number;
  }): Promise<SendOtpEmailResult> {
    if (config.supabaseUseEdgeEmail && config.supabaseUrl) {
      const res = await fetch(`${config.supabaseUrl}/functions/v1/send-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.supabaseAnonKey ? { apikey: config.supabaseAnonKey } : {}),
          ...(config.supabaseEdgeSecret ? { 'x-edge-secret': config.supabaseEdgeSecret } : {}),
        },
        body: JSON.stringify(params),
      });

      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Supabase send-otp edge call failed (${res.status})`);
      }
      return { sent: true, sandboxMode: false, via: 'supabase_edge', emailId: data.id };
    }

    if (!config.resendApiKey) {
      console.log(
        `[resend-sandbox] Login OTP for ${params.toEmail}: ${params.code} (expires in ${params.ttlMinutes}m)`
      );
      return { sent: true, sandboxMode: true, via: 'sandbox' };
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.resendFromEmail,
        to: [params.toEmail],
        subject: `Your CluelyClo Sign-In Code: ${params.code}`,
        html: `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px;">
            <h2 style="margin:0 0 12px;">CluelyClo Sign-In Code</h2>
            <p style="color:#475569;font-size:14px;">Use this one-time code to sign in to the CluelyClo dashboard or Windows overlay:</p>
            <div style="font-size:28px;font-weight:700;letter-spacing:6px;background:#0f172a;color:#f8fafc;padding:14px 20px;border-radius:8px;text-align:center;margin:16px 0;">
              ${params.code}
            </div>
            <p style="color:#64748b;font-size:12px;">This code expires in ${params.ttlMinutes} minutes.</p>
          </div>
        `,
        text: `Your CluelyClo sign-in code is ${params.code}. It expires in ${params.ttlMinutes} minutes.`,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      throw new Error(data.message || `Resend email failed (${res.status})`);
    }

    return { sent: true, sandboxMode: false, via: 'resend_direct', emailId: data.id };
  },
};
