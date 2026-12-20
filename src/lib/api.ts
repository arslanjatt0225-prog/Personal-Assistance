// Auth Bearer token is held strictly in JS memory (never localStorage or sessionStorage).
let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  let payload: { success?: boolean; data?: T; error?: string; code?: string } | null = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError(res.status, 'Server returned an unexpected response.');
  }

  if (res.status === 401 && path !== '/auth/login' && path !== '/auth/register' && onUnauthorized) {
    onUnauthorized();
  }

  if (!res.ok || payload?.success === false) {
    throw new ApiError(res.status, payload?.error || 'Request failed. Please try again.', payload?.code);
  }

  return payload?.data as T;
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
