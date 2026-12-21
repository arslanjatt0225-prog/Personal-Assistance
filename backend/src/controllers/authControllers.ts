import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  AuthSessionModel,
  NotificationSettingModel,
  PasswordResetTokenModel,
  UserModel,
  UserSettingModel,
} from '../models/index.ts';
import {
  SESSION_COOKIE_NAME,
  claimLegacyOwnerDataIfOwner,
  clearSessionCookie,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  parseCookies,
  setSessionCookie,
  verifyPassword,
} from '../utils/authCrypto.ts';
import { DEFAULT_NOTIFICATION_CATEGORIES } from '../utils/businessLogic.ts';
import { AppError, parseBody } from '../utils/validation.ts';

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80),
    email: z.string().trim().email('Enter a valid email address.').max(120),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
    confirmPassword: z.string().min(8).max(128).optional(),
    rememberMe: z.boolean().optional().default(true),
  })
  .refine((v) => v.confirmPassword === undefined || v.password === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
  rememberMe: z.boolean().optional().default(false),
});

const forgotSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(120),
});

const resetSchema = z
  .object({
    token: z.string().trim().min(20, 'Reset token is invalid or missing.').max(200),
    password: z.string().min(8, 'New password must be at least 8 characters.').max(128),
    confirmPassword: z.string().min(8).max(128).optional(),
  })
  .refine((v) => v.confirmPassword === undefined || v.password === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
    confirmPassword: z.string().min(8).max(128).optional(),
  })
  .refine((v) => v.confirmPassword === undefined || v.newPassword === v.confirmPassword, {
    message: 'New passwords do not match.',
    path: ['confirmPassword'],
  });

async function createSessionForUser(
  req: Request,
  res: Response,
  userId: string,
  rememberMe: boolean
): Promise<string> {
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const maxAgeSeconds = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);

  await AuthSessionModel.create({
    userId,
    tokenHash,
    rememberMe,
    expiresAt,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
  });

  setSessionCookie(req, res, rawToken, maxAgeSeconds);
  return expiresAt.toISOString();
}

async function ensureUserDefaults(userId: string, name: string, email: string) {
  await Promise.all([
    UserSettingModel.updateOne(
      { key: userId },
      {
        $setOnInsert: {
          key: userId,
          name,
          email,
          theme: 'light',
          timezone: 'Asia/Karachi',
          dateFormat: 'MMM D, YYYY',
          timeFormat: '12h',
          currency: 'Rs.',
        },
      },
      { upsert: true }
    ),
    NotificationSettingModel.updateOne(
      { key: userId },
      {
        $setOnInsert: {
          key: userId,
          enabled: true,
          soundEnabled: true,
          vibrationEnabled: true,
          quietHoursEnabled: false,
          quietHoursStart: '23:00',
          quietHoursEnd: '04:30',
          defaultSnoozeMinutes: 10,
          repeatReminder: false,
          categories: DEFAULT_NOTIFICATION_CATEGORIES,
        },
      },
      { upsert: true }
    ),
  ]);
}

async function sendResetEmailIfConfigured(email: string, name: string, resetUrl: string): Promise<boolean> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.EMAIL_FROM?.trim() || 'Mera Reminder <onboarding@resend.dev>';
  if (!resendKey) return false;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [email],
      subject: 'Reset your Mera Reminder password',
      text: `Hi ${name},\n\nUse this secure link to reset your password (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    }),
  });
  return response.ok;
}

export async function register(req: Request, res: Response) {
  const data = parseBody(registerSchema, req.body);
  const email = data.email.toLowerCase();

  const existing = await UserModel.findOne({ email });
  if (existing) {
    throw new AppError(409, 'An account with this email already exists. Try signing in instead.', 'EMAIL_EXISTS');
  }

  const ownerEmail = (process.env.OWNER_EMAIL || 'arslanjatt0225@gmail.com').trim().toLowerCase();
  const role = email === ownerEmail ? 'owner' : 'user';
  const passwordHash = await hashPassword(data.password);

  const user = await UserModel.create({
    name: data.name,
    email,
    passwordHash,
    role,
    lastLoginAt: new Date(),
  });

  const userId = String(user._id);
  // Migrate pre-existing personal records strictly for OWNER_EMAIL; all other new users start cleanly isolated
  await claimLegacyOwnerDataIfOwner(userId, email);
  await ensureUserDefaults(userId, user.name, user.email);

  const expiresAt = await createSessionForUser(req, res, userId, Boolean(data.rememberMe));
  const settingsDoc = await UserSettingModel.findOne({ key: userId });

  res.status(201).json({
    success: true,
    data: {
      user: user.toJSON(),
      settings: settingsDoc ? settingsDoc.toJSON() : null,
      expiresAt,
    },
  });
}

export async function login(req: Request, res: Response) {
  const data = parseBody(loginSchema, req.body);
  const email = data.email.toLowerCase();

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'Invalid email address or password.', 'INVALID_CREDENTIALS');
  }

  const valid = await verifyPassword(data.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'Invalid email address or password.', 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const userId = String(user._id);
  await claimLegacyOwnerDataIfOwner(userId, email);
  await ensureUserDefaults(userId, user.name, user.email);

  const expiresAt = await createSessionForUser(req, res, userId, Boolean(data.rememberMe));
  const settingsDoc = await UserSettingModel.findOne({ key: userId });

  res.json({
    success: true,
    data: {
      user: user.toJSON(),
      settings: settingsDoc ? settingsDoc.toJSON() : null,
      expiresAt,
    },
  });
}

export async function logout(req: Request, res: Response) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
  const rawToken = cookieToken || bearerToken;

  if (rawToken) {
    await AuthSessionModel.deleteOne({ tokenHash: hashToken(rawToken) }).catch(() => undefined);
  }
  clearSessionCookie(req, res);
  res.json({ success: true, data: { loggedOut: true } });
}

export async function me(req: Request, res: Response) {
  const userId = req.user!.id;
  await ensureUserDefaults(userId, req.user!.name, req.user!.email);
  const settingsDoc = await UserSettingModel.findOne({ key: userId });

  res.json({
    success: true,
    data: {
      user: req.user,
      settings: settingsDoc ? settingsDoc.toJSON() : null,
    },
  });
}

export async function forgotPassword(req: Request, res: Response) {
  const data = parseBody(forgotSchema, req.body);
  const email = data.email.toLowerCase();
  const user = await UserModel.findOne({ email });

  let emailSent = false;
  let previewResetUrl: string | undefined;

  if (user) {
    // Invalidate older unused tokens for this user
    await PasswordResetTokenModel.deleteMany({ userId: user._id, usedAt: { $exists: false } });

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash,
      expiresAt,
    });

    const baseOrigin =
      (typeof req.headers.origin === 'string' && req.headers.origin) ||
      process.env.APP_URL ||
      'https://mera-reminder-765fa2.netlify.app';
    const resetUrl = `${baseOrigin.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;

    try {
      emailSent = await sendResetEmailIfConfigured(user.email, user.name, resetUrl);
    } catch (err) {
      console.error('[Password Reset Email Error]', err instanceof Error ? err.message : err);
    }

    // Never expose reset token in production API responses; only return preview link in non-production without email provider
    if (!emailSent && process.env.NODE_ENV !== 'production') {
      previewResetUrl = resetUrl;
      console.log(`[Password Reset Preview] ${user.email}: ${resetUrl}`);
    }
  }

  res.json({
    success: true,
    data: {
      message: emailSent
        ? 'If an account matches that email, a password reset link has been sent.'
        : 'If an account matches that email, a secure password reset token has been generated.',
      emailSent,
      ...(previewResetUrl ? { previewResetUrl } : {}),
    },
  });
}

export async function resetPassword(req: Request, res: Response) {
  const data = parseBody(resetSchema, req.body);
  const tokenHash = hashToken(data.token);

  const tokenDoc = await PasswordResetTokenModel.findOne({
    tokenHash,
    usedAt: { $exists: false },
    expiresAt: { $gt: new Date() },
  });

  if (!tokenDoc) {
    throw new AppError(400, 'This password reset link is invalid or has expired. Please request a new one.', 'INVALID_RESET_TOKEN');
  }

  const user = await UserModel.findById(tokenDoc.userId).select('+passwordHash');
  if (!user) {
    throw new AppError(404, 'Account not found.', 'NOT_FOUND');
  }

  user.passwordHash = await hashPassword(data.password);
  await user.save();

  tokenDoc.usedAt = new Date();
  await tokenDoc.save();

  // Revoke all active sessions so old tokens cannot be reused after password reset
  await AuthSessionModel.deleteMany({ userId: user._id });
  clearSessionCookie(req, res);

  res.json({
    success: true,
    data: { message: 'Your password has been reset successfully. You can now sign in with your new password.' },
  });
}

export async function changePassword(req: Request, res: Response) {
  const data = parseBody(changePasswordSchema, req.body);
  const user = await UserModel.findById(req.user!.id).select('+passwordHash');
  if (!user) throw new AppError(404, 'Account not found.', 'NOT_FOUND');

  const ok = await verifyPassword(data.currentPassword, user.passwordHash);
  if (!ok) throw new AppError(400, 'Current password is incorrect.', 'INVALID_CREDENTIALS');

  user.passwordHash = await hashPassword(data.newPassword);
  await user.save();

  // Revoke all other active sessions except current one
  if (req.sessionId) {
    await AuthSessionModel.deleteMany({ userId: user._id, _id: { $ne: req.sessionId } });
  }

  res.json({ success: true, data: { message: 'Password updated successfully.' } });
}
