// API base URL supports split Netlify frontend -> Render backend deployments.
// In local dev / AI Studio single-server preview it defaults to same-origin /api.
const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/$/, '');

let onOwnerKeyRequired: (() => void) | null = null;

export function setOwnerKeyRequiredHandler(handler: () => void) {
  onOwnerKeyRequired = handler;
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
    databaseName?: string | null;
    error?: string;
  };
  ownerLockEnabled: boolean;
  productionLockMissing: boolean;
  ownerPaired: boolean;
  webPushConfigured: boolean;
}

const PUBLIC_PATHS = new Set(['/health', '/health/reconnect', '/owner/activate']);

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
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
    throw new ApiError(
      0,
      'Unable to reach the Mera Reminder API server. Check your internet connection or VITE_API_BASE_URL.',
      'NETWORK_ERROR'
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      res.status || 502,
      'Backend API server is not connected. Deploy the Express backend and set VITE_API_BASE_URL on Netlify.',
      'BACKEND_NOT_CONNECTED'
    );
  }

  let payload: { success?: boolean; data?: T; error?: string; code?: string } | null = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError(res.status, 'Server returned an unexpected response.', 'INVALID_RESPONSE');
  }

  const normalizedPath = path.split('?')[0];
  if (res.status === 401 && !PUBLIC_PATHS.has(normalizedPath) && onOwnerKeyRequired) {
    onOwnerKeyRequired();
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

/**
 * Silently exchanges a one-time private owner link fragment (/#owner=<KEY> or /#unlock=<KEY>)
 * for a persistent HTTP-only signed cookie — immediately strips the hash from the URL bar
 * and never shows a Login or Signup screen.
 */
export async function activateOwnerFromUrlHash(): Promise<{ activated: boolean; attempted: boolean; error?: string }> {
  const hash = window.location.hash || '';
  const prefix = hash.startsWith('#owner=') ? '#owner=' : hash.startsWith('#unlock=') ? '#unlock=' : '';
  if (!prefix) return { activated: false, attempted: false };

  const key = decodeURIComponent(hash.slice(prefix.length)).trim();
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  if (!key) return { activated: false, attempted: true, error: 'Owner access key was empty.' };

  try {
    await apiRequest<{ paired: boolean }>('/owner/activate', {
      method: 'POST',
      body: JSON.stringify({ key }),
    });
    return { activated: true, attempted: true };
  } catch (err) {
    return { activated: false, attempted: true, error: formatApiError(err) };
  }
}

export async function activateOwnerKey(key: string): Promise<{ ok: boolean; error?: string }> {
  const trimmed = key.trim();
  if (!trimmed) return { ok: false, error: 'Enter your private owner access key.' };
  try {
    await apiRequest<{ paired: boolean }>('/owner/activate', {
      method: 'POST',
      body: JSON.stringify({ key: trimmed }),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatApiError(err) };
  }
}

export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'MONGODB_NOT_CONFIGURED') {
      return 'Database is not connected yet. Set MONGODB_URI on the backend server to enable cloud storage.';
    }
    if (err.code === 'OWNER_LOCK_UNCONFIGURED') {
      return 'Production security key missing. Set OWNER_ACCESS_KEY on the backend server to protect private records.';
    }
    if (err.code === 'OWNER_KEY_REQUIRED') {
      return 'This personal workspace is protected. Pair this device once with your private owner access key.';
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
