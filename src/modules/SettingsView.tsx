import React, { useRef, useState } from 'react';
import { Download, Settings, Upload, User } from 'lucide-react';
import { auth, firebaseProjectId } from '../lib/firebase.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { PublicUser, ThemeMode, UserSettings } from '../lib/types.ts';
import { updateUserProfileDoc } from '../services/authService.ts';
import { exportAllUserFirestoreData, updateUserSettingsDoc, uploadAvatarToStorage } from '../services/settingsService.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';

interface SettingsViewProps {
  user: PublicUser;
  settings: UserSettings;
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
  onUserUpdated,
  onSettingsUpdated,
}: SettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [dateFormat, setDateFormat] = useState(settings.dateFormat);
  const [timeFormat, setTimeFormat] = useState(settings.timeFormat);
  const [currency, setCurrency] = useState(settings.currency);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const downloadUrl = await uploadAvatarToStorage(file);
      setAvatarUrl(downloadUrl);
      const updated = await updateUserProfileDoc({ avatarUrl: downloadUrl });
      onUserUpdated(updated);
      setMessage('Profile photo uploaded to Firebase Storage and saved.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('storage/') || raw.includes('404')) {
        setError('Firebase Storage upload failed. Make sure Storage is enabled and storage.rules are deployed on personal-assistance-f3959.');
      } else {
        setError(formatReadableFirebaseError(err));
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const updated = await updateUserProfileDoc({ name, phone, bio, avatarUrl: avatarUrl || '' });
      onUserUpdated(updated);
      setMessage('Profile updated in Cloud Firestore.');
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const updated = await updateUserSettingsDoc({ theme, timezone, dateFormat, timeFormat, currency });
      onSettingsUpdated(updated);
      setMessage('Appearance and regional settings saved.');
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const exportData = async () => {
    setError('');
    setMessage('');
    if (!auth.currentUser) {
      setError('Owner cloud session is not active on this browser yet.');
      return;
    }
    try {
      const payload = await exportAllUserFirestoreData(user.id);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mera-reminder-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('Cloud Firestore export downloaded.');
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-slate-800 to-indigo-900 text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Settings className="w-5 h-5" /> Settings & Preferences
          </h2>
          <p className="text-sm text-indigo-100 mt-1">Manage your profile, Storage avatar, theme, timezone, data export, and PWA install.</p>
        </div>
        <div className="w-full sm:w-auto">
          <PWAInstallButton compact />
        </div>
      </div>

      <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/60 px-4 py-3 text-xs text-indigo-900 dark:text-indigo-200">
        <strong>Firebase Project:</strong> <code className="font-mono font-semibold">{firebaseProjectId}</code> (single-user owner-locked Cloud Firestore &amp; Storage). Profile photo uploads require Firebase Storage enabled and <code>storage.rules</code> deployed.
      </div>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}
      {message && <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-200">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={saveProfile} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-sm">
          <h3 className="text-base font-bold flex items-center gap-2"><User className="w-4 h-4 text-indigo-600" /> Profile Information</h3>

          <div className="flex items-center gap-4">
            {avatarUrl ? (
              <img src={avatarUrl} alt={name} referrerPolicy="no-referrer" className="w-14 h-14 rounded-full object-cover border border-slate-300 dark:border-slate-700" />
            ) : (
              <div className="w-14 h-14 rounded-full bg-indigo-600 text-white flex items-center justify-center text-lg font-bold">
                {name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" /> {uploading ? 'Uploading…' : 'Upload Photo (Storage)'}
              </button>
              <p className="text-[11px] text-slate-500 mt-1">Image files under 5 MB stored in Firebase Storage.</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Full Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Email (read-only)</label>
            <input disabled value={user.email} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/50 text-sm opacity-75" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Profile Picture URL</label>
              <input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Bio</label>
            <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 cursor-pointer">Save Profile</button>
        </form>

        <form onSubmit={savePreferences} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 shadow-sm">
          <h3 className="text-base font-bold">Appearance & Regional</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Theme</label>
              <select value={theme} onChange={(e) => setTheme(e.target.value as ThemeMode)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Timezone</label>
              <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
                {[...new Set([timezone, ...TIMEZONES].filter(Boolean))].map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Date Format</label>
              <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value as UserSettings['dateFormat'])} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
                <option value="MMM D, YYYY">MMM D, YYYY</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Time Format</label>
              <select value={timeFormat} onChange={(e) => setTimeFormat(e.target.value as UserSettings['timeFormat'])} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
                <option value="12h">12-hour</option>
                <option value="24h">24-hour</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Currency Symbol</label>
            <input value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 cursor-pointer">Save Settings</button>
        </form>

        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div>
            <h3 className="text-base font-bold">Data Export &amp; Privacy</h3>
            <p className="text-xs text-slate-500 mt-1">Download all of your owner-locked Cloud Firestore records as a portable JSON archive.</p>
          </div>
          <button onClick={exportData} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer shrink-0">
            <Download className="w-4 h-4" /> Export My Data (JSON)
          </button>
        </div>
      </div>
    </div>
  );
}
