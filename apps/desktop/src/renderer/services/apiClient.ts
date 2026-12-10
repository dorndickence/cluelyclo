import type { InterviewSession, PublicUser, QuotaStatus, TelemetryEventType } from '@cluelyclo/shared';

const DEFAULT_API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:4000';

export class DesktopApiClient {
  private baseUrl: string = DEFAULT_API_URL;
  private token: string | null = null;

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  getWsUrl(): string {
    const wsBase = this.baseUrl.replace(/^http/i, 'ws');
    return `${wsBase}/ws?token=${encodeURIComponent(this.token || '')}`;
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  }

  async login(email: string, password: string): Promise<{ user: PublicUser; token: string }> {
    const data = await this.request<{ user: PublicUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.token = data.token;
    return data;
  }

  async requestOtp(email: string): Promise<{
    ok: boolean;
    sandboxMode: boolean;
    sandboxCode?: string;
    message: string;
  }> {
    return this.request('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async verifyOtp(email: string, code: string): Promise<{ user: PublicUser; token: string }> {
    const data = await this.request<{ user: PublicUser; token: string }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
    this.token = data.token;
    return data;
  }

  async listSessions(): Promise<InterviewSession[]> {
    const data = await this.request<{ sessions: InterviewSession[] }>('/api/sessions');
    return data.sessions;
  }

  async createSession(params: {
    title: string;
    candidateLabel?: string;
    systemContext?: string;
  }): Promise<InterviewSession> {
    const data = await this.request<{ session: InterviewSession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return data.session;
  }

  async getQuota(): Promise<QuotaStatus> {
    const data = await this.request<{ quota: QuotaStatus }>('/api/usage/quota');
    return data.quota;
  }

  async recordTelemetry(params: {
    sessionId: string;
    eventType: TelemetryEventType;
    metadata?: Record<string, unknown>;
    latencyMs?: number | null;
  }): Promise<void> {
    await this.request('/api/telemetry', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }
}

export const apiClient = new DesktopApiClient();
