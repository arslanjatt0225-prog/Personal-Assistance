import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { connectMongoDB, isMongoConfigured, isMongoConnected } from '../config/database.ts';
import { UserModel } from '../models/index.ts';
import { parseCookies } from '../utils/authCrypto.ts';

export const OWNER_COOKIE_NAME = 'mera_owner';
const OWNER_COOKIE_MAX_AGE_SEC = 180 * 24 * 60 * 60; // 180 days persistent personal device pairing

export interface OwnerContext {
  id: string;
  name: string;
  email: string;
  phone?: string;
  bio?: string;
  avatarUrl?: string;
  role: 'owner';
  createdAt?: string;
  updatedAt?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: OwnerContext;
    }
  }
}

export function constantTimeBearerMatch(authHeader: string | undefined, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided) return false;
  return constantTimeSecretMatch(provided, expectedSecret);
}

export function constantTimeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function getConfiguredOwnerAccessKey(): string {
  return process.env.OWNER_ACCESS_KEY?.trim() || '';
}

export function isOwnerLockConfigured(): boolean {
  return Boolean(getConfiguredOwnerAccessKey());
}

export function isProductionLockMissing(): boolean {
  return process.env.NODE_ENV === 'production' && !isOwnerLockConfigured();
}

export function signOwnerCookieValue(secret: string): string {
  return crypto.createHmac('sha256', secret).update('mera-reminder-single-owner-v1').digest('base64url');
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  return process.env.NODE_ENV === 'production';
}

export function setOwnerCookie(req: Request, res: Response, secret: string): void {
  const token = signOwnerCookieValue(secret);
  const parts = [
    `${OWNER_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${OWNER_COOKIE_MAX_AGE_SEC}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearOwnerCookie(req: Request, res: Response): void {
  const parts = [`${OWNER_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isOriginTrustedForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  if (!origin) return true;

  try {
    const originUrl = new URL(origin);
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (forwardedHost && originUrl.host === forwardedHost) return true;
    if (originUrl.hostname.endsWith('.run.app')) return true;
    const allowed = new Set([
      'https://merareminder.netlify.app',
      'https://mera-reminder-765fa2.netlify.app',
      'https://earnest-crostata-5285ad.netlify.app',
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

export function getOwnerKey(req: Request): string {
  return req.user?.id || 'owner';
}

// Short cache to avoid looking up the single owner document on every request
let cachedOwner: { email: string; value: OwnerContext; expiresAt: number } | null = null;

export async function resolveSingleOwnerContext(): Promise<OwnerContext> {
  const ownerEmail = (process.env.OWNER_EMAIL || 'arslanjatt0225@gmail.com').trim().toLowerCase();
  const ownerName = (process.env.OWNER_DISPLAY_NAME || 'Arslan Jutt').trim();
  const now = Date.now();

  if (cachedOwner && cachedOwner.email === ownerEmail && cachedOwner.expiresAt > now) {
    return cachedOwner.value;
  }

  let context: OwnerContext = {
    id: 'owner',
    name: ownerName,
    email: ownerEmail,
    phone: '',
    bio: '',
    avatarUrl: '',
    role: 'owner',
  };

  try {
    const existingOwner = await UserModel.findOne({ email: ownerEmail }).lean();
    if (existingOwner?._id) {
      context = {
        id: String(existingOwner._id),
        name: String(existingOwner.name || ownerName),
        email: String(existingOwner.email || ownerEmail),
        phone: String(existingOwner.phone || ''),
        bio: String(existingOwner.bio || ''),
        avatarUrl: String(existingOwner.avatarUrl || ''),
        role: 'owner',
      };
    }
  } catch {
    // Fallback cleanly to 'owner' if user collection lookup fails
  }

  cachedOwner = { email: ownerEmail, value: context, expiresAt: now + 30_000 };
  return context;
}

export function clearOwnerContextCache(): void {
  cachedOwner = null;
}

/**
 * Single-owner private access guard (zero Login/Signup UI).
 * - In production, fails closed (503) if OWNER_ACCESS_KEY is unset.
 * - When OWNER_ACCESS_KEY is set, requires either the HTTP-only signed owner cookie
 *   (issued once via POST /api/owner/activate) or Authorization: Bearer <OWNER_ACCESS_KEY>.
 * - Never exposes private MongoDB records or financial APIs publicly.
 */
export async function requireOwnerAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const expectedKey = getConfiguredOwnerAccessKey();

    if (isProductionLockMissing()) {
      res.status(503).json({
        success: false,
        error: 'Private access key missing. Set OWNER_ACCESS_KEY on the backend server to protect personal records.',
        code: 'OWNER_LOCK_UNCONFIGURED',
      });
      return;
    }

    if (expectedKey) {
      const cookies = parseCookies(req.headers.cookie);
      const cookieSig = cookies[OWNER_COOKIE_NAME] || '';
      const expectedSig = signOwnerCookieValue(expectedKey);
      const validCookie = Boolean(cookieSig) && constantTimeSecretMatch(cookieSig, expectedSig);
      const validBearer = constantTimeBearerMatch(req.headers.authorization, expectedKey);

      if (!validCookie && !validBearer) {
        res.status(401).json({
          success: false,
          error: 'This personal workspace is protected. Pair this device with your private OWNER_ACCESS_KEY once to continue.',
          code: 'OWNER_KEY_REQUIRED',
        });
        return;
      }

      if (validCookie && !validBearer && !isOriginTrustedForCookieMutation(req)) {
        res.status(403).json({
          success: false,
          error: 'Cross-site request blocked.',
          code: 'CSRF_BLOCKED',
        });
        return;
      }
    }

    req.user = await resolveSingleOwnerContext();
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireDatabase(_req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!isMongoConfigured()) {
    res.status(503).json({
      success: false,
      error: 'MongoDB Atlas is not configured. Set MONGODB_URI on the backend server.',
      code: 'MONGODB_NOT_CONFIGURED',
    });
    return;
  }
  if (!isMongoConnected()) {
    const ok = await connectMongoDB();
    if (!ok || !isMongoConnected()) {
      res.status(503).json({
        success: false,
        error: 'MongoDB Atlas is currently unreachable. Check MONGODB_URI and Atlas network access.',
        code: 'MONGODB_DISCONNECTED',
      });
      return;
    }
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
