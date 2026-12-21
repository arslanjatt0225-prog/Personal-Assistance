import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import {
  ChallengeEntryModel,
  ChallengeModel,
  DailyTargetModel,
  ExpenseModel,
  HabitEntryModel,
  HabitModel,
  IncomeModel,
  NotificationHistoryModel,
  NotificationSettingModel,
  PayableModel,
  PaymentTransactionModel,
  PushSubscriptionModel,
  ReceivableModel,
  ReminderModel,
  SavingsGoalModel,
  SavingsTransactionModel,
  SocialMediaPostModel,
  TaskModel,
  UserSettingModel,
} from '../models/index.ts';

export const SESSION_COOKIE_NAME = 'mera_session';
const SCRYPT_KEYLEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, expected.length, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(req: Request, res: Response, token: string, maxAgeSeconds: number): void {
  const isSecure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(maxAgeSeconds)}`,
  ];
  if (isSecure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isSecure = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isSecure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

/**
 * Safely assigns pre-existing single-owner documents (ownerKey: 'owner')
 * strictly to the configured OWNER_EMAIL account — never to any other newly registered user.
 */
export async function claimLegacyOwnerDataIfOwner(userId: string, email: string): Promise<void> {
  const ownerEmail = (process.env.OWNER_EMAIL || 'arslanjatt0225@gmail.com').trim().toLowerCase();
  if (email.trim().toLowerCase() !== ownerEmail) return;

  const ownerScopedModels = [
    TaskModel,
    DailyTargetModel,
    HabitModel,
    HabitEntryModel,
    ChallengeModel,
    ChallengeEntryModel,
    SocialMediaPostModel,
    ReceivableModel,
    PayableModel,
    PaymentTransactionModel,
    IncomeModel,
    ExpenseModel,
    SavingsGoalModel,
    SavingsTransactionModel,
    ReminderModel,
    NotificationHistoryModel,
    PushSubscriptionModel,
  ];

  await Promise.all(
    ownerScopedModels.map((Model) => Model.updateMany({ ownerKey: 'owner' }, { $set: { ownerKey: userId } }))
  );

  // Safely migrate legacy singleton settings docs only if user has none yet
  const [legacyUserSetting, existingUserSetting] = await Promise.all([
    UserSettingModel.findOne({ key: 'owner' }),
    UserSettingModel.findOne({ key: userId }),
  ]);
  if (legacyUserSetting && !existingUserSetting) {
    legacyUserSetting.key = userId;
    await legacyUserSetting.save();
  }

  const [legacyNotifSetting, existingNotifSetting] = await Promise.all([
    NotificationSettingModel.findOne({ key: 'owner' }),
    NotificationSettingModel.findOne({ key: userId }),
  ]);
  if (legacyNotifSetting && !existingNotifSetting) {
    legacyNotifSetting.key = userId;
    await legacyNotifSetting.save();
  }
}
