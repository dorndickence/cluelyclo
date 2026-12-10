import type {
  AdminSessionSummary,
  AdminUserSummary,
  BillingPlan,
  BillingPlanId,
  InterviewSession,
  PublicUser,
  QuotaStatus,
  SessionSummaryMetrics,
  SubscriptionRecord,
  TelemetryEvent,
  TelemetryEventType,
  TranscriptEntry,
  UserRole,
} from '@cluelyclo/shared';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
const TOKEN_KEY = 'cluelyclo_web_token';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `API Error (${res.status})`);
  }
  return data as T;
}

export const webApi = {
  async login(email: string, password: string): Promise<{ user: PublicUser; token: string }> {
    const res = await apiFetch<{ user: PublicUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    return res;
  },

  async requestOtp(email: string): Promise<{
    ok: boolean;
    sandboxMode: boolean;
    sandboxCode?: string;
    message: string;
  }> {
    return apiFetch('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async verifyOtp(email: string, code: string): Promise<{ user: PublicUser; token: string }> {
    const res = await apiFetch<{ user: PublicUser; token: string }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
    setStoredToken(res.token);
    return res;
  },

  async me(): Promise<PublicUser> {
    const res = await apiFetch<{ user: PublicUser }>('/api/auth/me');
    return res.user;
  },

  async getQuota(): Promise<QuotaStatus> {
    const res = await apiFetch<{ quota: QuotaStatus }>('/api/usage/quota');
    return res.quota;
  },

  async listSessions(): Promise<InterviewSession[]> {
    const res = await apiFetch<{ sessions: InterviewSession[] }>('/api/sessions');
    return res.sessions;
  },

  async createSession(payload: {
    title: string;
    candidateLabel: string;
    systemContext: string;
  }): Promise<InterviewSession> {
    const res = await apiFetch<{ session: InterviewSession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.session;
  },

  async getSessionDetail(id: string): Promise<{
    session: InterviewSession;
    transcripts: TranscriptEntry[];
    telemetry: TelemetryEvent[];
    metrics: SessionSummaryMetrics;
  }> {
    return apiFetch(`/api/sessions/${id}`);
  },

  async updateSession(
    id: string,
    patch: {
      title?: string;
      systemContext?: string;
      anticheatNotes?: string;
      detectedByAnticheat?: boolean | null;
      status?: 'active' | 'ended';
    }
  ): Promise<InterviewSession> {
    const res = await apiFetch<{ session: InterviewSession }>(`/api/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return res.session;
  },

  async recordTelemetry(payload: {
    sessionId: string;
    eventType: TelemetryEventType;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await apiFetch('/api/telemetry', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async addDemoTranscript(
    sessionId: string,
    text: string,
    speaker: 'interviewer' | 'candidate'
  ): Promise<TranscriptEntry> {
    const res = await apiFetch<{ entry: TranscriptEntry }>(
      `/api/sessions/${sessionId}/transcript-demo`,
      {
        method: 'POST',
        body: JSON.stringify({ text, speaker }),
      }
    );
    return res.entry;
  },

  async getBillingPlans(): Promise<{
    plans: BillingPlan[];
    subscription: SubscriptionRecord;
    paystackConfigured: boolean;
  }> {
    return apiFetch('/api/billing/plans');
  },

  async initializePaystack(planId: 'pro' | 'enterprise'): Promise<{
    authorizationUrl: string;
    accessCode: string;
    reference: string;
    sandboxMode: boolean;
  }> {
    return apiFetch('/api/billing/initialize', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
  },

  async verifyPaystack(reference: string): Promise<{
    subscription: SubscriptionRecord;
    quota: QuotaStatus;
    sandboxMode: boolean;
  }> {
    return apiFetch('/api/billing/verify', {
      method: 'POST',
      body: JSON.stringify({ reference }),
    });
  },

  async getAdminOverview(): Promise<{
    databaseDriver: string;
    totalUsers: number;
    totalSessions: number;
    activeSessions: number;
    totalTelemetryEvents: number;
    aiRequestsToday: number;
    aiTokensToday: number;
  }> {
    return apiFetch('/api/admin/overview');
  },

  async getAdminUsers(): Promise<AdminUserSummary[]> {
    const res = await apiFetch<{ users: AdminUserSummary[] }>('/api/admin/users');
    return res.users;
  },

  async adminCreateUser(payload: {
    email: string;
    name: string;
    password: string;
    role: UserRole;
  }): Promise<PublicUser> {
    const res = await apiFetch<{ user: PublicUser }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.user;
  },

  async adminUpdateUser(
    id: string,
    patch: {
      role?: UserRole;
      disabled?: boolean;
      planId?: BillingPlanId;
    }
  ): Promise<AdminUserSummary> {
    const res = await apiFetch<{ userSummary: AdminUserSummary }>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return res.userSummary;
  },

  async adminDeleteUser(id: string): Promise<void> {
    await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
  },

  async getAdminSessions(): Promise<AdminSessionSummary[]> {
    const res = await apiFetch<{ sessions: AdminSessionSummary[] }>('/api/admin/sessions');
    return res.sessions;
  },
};
