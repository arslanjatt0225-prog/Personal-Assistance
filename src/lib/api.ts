// API base URL supports split Netlify frontend -> Render backend deployments.
// In local dev / AI Studio single-server preview it defaults to same-origin /api.
const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/$/, '');

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}/api${normalized}`;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface BackendHealthStatus {
  status: string;
  engine: string;
  database: {
    connected: boolean;
    status: string;
    configured: boolean;
    error?: string;
  };
  webPushConfigured: boolean;
}

const AUTH_EXEMPT_PATHS = new Set([
  '/health',
  '/health/reconnect',
  '/auth/login',
  '/auth/register',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/me',
]);

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  // Custom header satisfies backend CSRF check on cookie-authenticated mutations
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the Mera Reminder API server. Check your internet connection or VITE_API_BASE_URL.', 'NETWORK_ERROR');
  }

  let payload: { success?: boolean; data?: T; error?: string; code?: string } | null = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError(res.status, 'Server returned an unexpected response.', 'INVALID_RESPONSE');
  }

  const normalizedPath = path.split('?')[0];
  if (res.status === 401 && !AUTH_EXEMPT_PATHS.has(normalizedPath) && onUnauthorized) {
    onUnauthorized();
  }

  if (!res.ok || payload?.success === false) {
    throw new ApiError(res.status, payload?.error || 'Request failed. Please try again.', payload?.code);
  }

  return payload?.data as T;
}

export async function checkBackendHealth(): Promise<BackendHealthStatus> {
  return apiRequest<BackendHealthStatus>('/health');
}

export async function reconnectBackendDatabase(): Promise<BackendHealthStatus> {
  return apiRequest<BackendHealthStatus>('/health/reconnect', { method: 'POST' });
}

export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'MONGODB_NOT_CONFIGURED') {
      return 'Database is not connected yet. Set MONGODB_URI on the backend server to enable cloud storage.';
    }
    if (err.status === 401 && !err.message) {
      return 'Please sign in to access your Mera Reminder workspace.';
    }
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

export function formatCurrency(amount: number, currency = 'Rs.'): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}

export function formatTimeDisplay(hhmm: string, format: '12h' | '24h' = '12h'): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  if (format === '24h') return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

export function localTodayIso(timezone = 'Asia/Karachi'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timezone,
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback
  }
  return new Date().toISOString().slice(0, 10);
}
