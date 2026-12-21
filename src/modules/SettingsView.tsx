import React, { useState } from 'react';
import { Database, Download, Settings, User } from 'lucide-react';
import { formatApiError } from '../lib/api.ts';
import type { PublicUser, ThemeMode, UserSettings } from '../lib/types.ts';
import { exportAllUserData, updateUserSettingsDoc } from '../services/settingsService.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';

interface SettingsViewProps {
  user: PublicUser;
  settings: UserSettings;
  cloudReady?: boolean;
  onUserUpdated: (user: PublicUser) => void;
  onSettingsUpdated: (settings: UserSettings) => void;
}

const TIMEZONES = [
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Kolkata',
  'UTC',
];

export function SettingsView({
  user,
  settings,
  cloudReady = true,
  onUserUpdated,
  onSettingsUpdated,
}: SettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');

  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [dateFormat, setDateFormat] = useState(settings.dateFormat);
  const [timeFormat, setTimeFormat] = useState(settings.timeFormat);
  const [currency, setCurrency] = useState(settings.currency);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!cloudReady) {
      setError('Connect MongoDB Atlas on the backend server to save profile updates.');
      return;
    }
    try {
      const bundle = await updateUserSettingsDoc({ name, phone, bio, avatarUrl: avatarUrl.trim() });
      onUserUpdated(bundle.profile);
      setMessage('Profile updated in MongoDB.');
    } catch (err) {
      setError(formatApiError(err));
    }
  };

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    onSettingsUpdated({ ...settings, theme, timezone, dateFormat, timeFormat, currency });
    if (!cloudReady) {
      setMessage('Theme preview updated locally. Connect MongoDB Atlas to persist changes across devices.');
      return;
    }
    try {
      const bundle = await updateUserSettingsDoc({ theme, timezone, dateFormat, timeFormat, currency });
      onSettingsUpdated(bundle.settings);
      setMessage('Appearance and regional settings saved to MongoDB.');
    } catch (err) {
      setError(formatApiError(err));
    }
  };

  const exportData = async () => {
    setError('');
    setMessage('');
    if (!cloudReady) {
      setError('Connect MongoDB Atlas to export your cloud backup.');
      return;
    }
    try {
      const payload = await exportAllUserData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mera-reminder-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('MongoDB JSON backup downloaded.');
    } catch (err) {
      setError(formatApiError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-slate-800 to-indigo-900 text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Settings className="w-5 h-5" /> Settings &amp; Preferences
          </h2>
          <p className="text-sm text-indigo-100 mt-1">Manage your profile, theme, timezone, currency, data backup, and PWA install.</p>
        </div>
        <div className="w-full sm:w-auto">
          <PWAInstallButton compact />
        </div>
      </div>

      <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/60 px-4 py-3 text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-2.5">
        <Database className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
        <span>
          <strong>Backend Database:</strong> MongoDB Atlas (via Node.js + Express REST API).{' '}
          {cloudReady ? 'Connected and syncing live.' : 'Waiting for backend/database connection.'}
        </span>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-200">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={saveProfile} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-sm">
          <h3 className="text-base font-bold flex items-center gap-2">
            <User className="w-4 h-4 text-indigo-600" /> Profile Information
          </h3>

          <div className="flex items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={name}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-300 dark:border-slate-700"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-indigo-600 text-white flex items-center justify-center text-lg font-bold">
                {name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Use any direct <code className="font-mono">https://</code> image URL below for your avatar.
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Full Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Owner Email (read-only)</label>
            <input
              disabled
              value={user.email}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/50 text-sm opacity-75"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Profile Picture URL</label>
              <input
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Bio</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 cursor-pointer"
          >
            Save Profile
          </button>
        </form>

        <form onSubmit={savePreferences} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-sm">
          <h3 className="text-base font-bold">Appearance &amp; Regional</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Theme</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeMode)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {[...new Set([timezone, ...TIMEZONES].filter(Boolean))].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Date Format</label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as UserSettings['dateFormat'])}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="MMM D, YYYY">MMM D, YYYY</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Time Format</label>
              <select
                value={timeFormat}
                onChange={(e) => setTimeFormat(e.target.value as UserSettings['timeFormat'])}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="12h">12-hour</option>
                <option value="24h">24-hour</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Currency Symbol</label>
            <input
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 cursor-pointer"
          >
            Save Settings
          </button>
        </form>

        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div>
            <h3 className="text-base font-bold">Data Export &amp; Backup</h3>
            <p className="text-xs text-slate-500 mt-1">Download all 18 MongoDB collections as a portable JSON backup file.</p>
          </div>
          <button
            onClick={exportData}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" /> Export My Data (JSON)
          </button>
        </div>
      </div>
    </div>
  );
}
