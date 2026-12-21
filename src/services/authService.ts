import { apiRequest } from '../lib/api.ts';
import type { PublicUser } from '../lib/types.ts';

export interface AuthSessionResponse {
  user: PublicUser & { role?: 'user' | 'owner'; lastLoginAt?: string };
}

export interface ForgotPasswordResponse {
  message: string;
  emailSent: boolean;
  previewResetUrl?: string;
}

export async function fetchCurrentSession(): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/me');
}

export async function loginAccount(input: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function logoutAccount(): Promise<void> {
  await apiRequest<{ message: string }>('/auth/logout', { method: 'POST' });
}

export async function requestPasswordReset(email: string): Promise<ForgotPasswordResponse> {
  return apiRequest<ForgotPasswordResponse>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function confirmPasswordReset(input: {
  token: string;
  password: string;
  confirmPassword: string;
}): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function changeAccountPassword(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
