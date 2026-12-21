import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { isMongoConfigured, isMongoConnected } from '../config/database.ts';
import { AuthSessionModel, UserModel } from '../models/index.ts';
import { SESSION_COOKIE_NAME, clearSessionCookie, hashToken, parseCookies } from '../utils/authCrypto.ts';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  bio?: string;
  avatarUrl?: string;
  role: 'user' | 'owner';
  createdAt?: string;
  updatedAt?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionId?: string;
    }
  }
}

export function constantTimeBearerMatch(authHeader: string | undefined, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expectedSecret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function getOwnerKey(req: Request): string {
  if (!req.user?.id) {
    throw new Error('Authenticated user missing from request context.');
  }
  return req.user.id;
}

function isOriginTrustedForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  // Custom header cannot be set cross-site by simple form posts without CORS preflight approval
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;

  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients / same-origin curl without Origin header

  try {
    const originUrl = new URL(origin);
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (forwardedHost && originUrl.host === forwardedHost) return true;
    if (originUrl.hostname.endsWith('.run.app')) return true;
    const allowed = new Set([
      'https://mera-reminder-765fa2.netlify.app',
      ...(process.env.CORS_ORIGIN || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ]);
    return allowed.has(origin);
  } catch {
    return false;
  }
}

/**
 * Verifies HTTP-only session cookie (or optional Authorization: Bearer token)
 * against hashed AuthSession documents stored in MongoDB Atlas.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';

    const rawToken = cookieToken || bearerToken;
    if (!rawToken) {
      res.status(401).json({
        success: false,
        error: 'Please sign in to access your Mera Reminder workspace.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    // CSRF protection on cookie-authenticated mutations
    if (cookieToken && !bearerToken && !isOriginTrustedForCookieMutation(req)) {
      res.status(403).json({
        success: false,
        error: 'Cross-site request blocked.',
        code: 'CSRF_BLOCKED',
      });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const session = await AuthSessionModel.findOne({
      tokenHash,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      if (cookieToken) clearSessionCookie(req, res);
      res.status(401).json({
        success: false,
        error: 'Your session has expired. Please sign in again.',
        code: 'SESSION_EXPIRED',
      });
      return;
    }

    const userDoc = await UserModel.findById(session.userId);
    if (!userDoc) {
      await AuthSessionModel.deleteOne({ _id: session._id });
      if (cookieToken) clearSessionCookie(req, res);
      res.status(401).json({
        success: false,
        error: 'Account not found. Please sign in again.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    const u = userDoc.toJSON() as unknown as AuthenticatedUser;
    req.user = {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone || '',
      bio: u.bio || '',
      avatarUrl: u.avatarUrl || '',
      role: u.role === 'owner' ? 'owner' : 'user',
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
    req.sessionId = String(session._id);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireDatabase(_req: Request, res: Response, next: NextFunction): void {
  if (!isMongoConfigured()) {
    res.status(503).json({
      success: false,
      error: 'MongoDB Atlas is not configured. Set MONGODB_URI on the backend server.',
      code: 'MONGODB_NOT_CONFIGURED',
    });
    return;
  }
  if (!isMongoConnected()) {
    res.status(503).json({
      success: false,
      error: 'MongoDB Atlas is currently unreachable. Check MONGODB_URI and Atlas network access.',
      code: 'MONGODB_DISCONNECTED',
    });
    return;
  }
  next();
}

export function requireCronSecret(req: Request, res: Response, next: NextFunction): void {
  const secret = process.env.CRON_SECRET?.trim() || '';
  if (!secret) {
    res.status(503).json({
      success: false,
      error: 'CRON_SECRET is not configured on the server.',
      code: 'CRON_SECRET_NOT_CONFIGURED',
    });
    return;
  }
  if (!constantTimeBearerMatch(req.headers.authorization, secret)) {
    res.status(401).json({
      success: false,
      error: 'Invalid cron bearer token.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  next();
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number; message: string }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'global';
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    entry.count++;
    if (entry.count > options.maxRequests) {
      res.status(429).json({ success: false, error: options.message, code: 'RATE_LIMITED' });
      return;
    }
    next();
  };
}
