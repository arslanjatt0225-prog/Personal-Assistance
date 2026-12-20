import { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Info, Send, Smartphone, Trash2, Vibrate, Volume2 } from 'lucide-react';
import { firebaseVapidKey } from '../lib/firebase.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { NotificationCategory, NotificationPreferences, NotificationRecordItem } from '../lib/types.ts';
import {
  getNotificationSettings,
  listNotificationHistory,
  listPushSubscriptions,
  markNotificationOpened,
  queueTestNotification,
  registerFCMDeviceToken,
  removePushSubscription,
  snoozeNotification,
  updateNotificationSettings,
  type PushSubscriptionItem,
} from '../services/notificationService.ts';

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  task: 'Task reminders',
  daily_target: 'Daily target reminders',
  prayer: 'Prayer reminders',
  sadqa: 'Sadqa reminders',
  quran: 'Quran reminders',
  challenge: 'Challenge reminders',
  social_media: 'Social media reminders',
  payment: 'Payment reminders',
  savings: 'Savings reminders',
  custom: 'Custom reminders',
};

export function NotificationsView({ uid, onDataChanged }: { uid: string; onDataChanged: () => void }) {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [history, setHistory] = useState<NotificationRecordItem[]>([]);
  const [subs, setSubs] = useState<PushSubscriptionItem[]>([]);
  const [browserPerm, setBrowserPerm] = useState<string>(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setError('');
    try {
      const [p, h, s] = await Promise.all([
        getNotificationSettings(uid),
        listNotificationHistory(uid),
        listPushSubscriptions(uid),
      ]);
      setPrefs(p);
      setHistory(h);
      setSubs(s);
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  useEffect(() => {
    load();
  }, [uid]);

  const updatePrefs = async (patch: Partial<NotificationPreferences>) => {
    if (!prefs) return;
    setError('');
    try {
      await updateNotificationSettings(uid, patch);
      setPrefs({ ...prefs, ...patch });
      setMessage('Notification preferences saved to Cloud Firestore.');
      setTimeout(() => setMessage(''), 2500);
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleRegisterFCM = async () => {
    setError('');
    setMessage('');
    const result = await registerFCMDeviceToken(uid);
    if (typeof Notification !== 'undefined') setBrowserPerm(Notification.permission);
    if (result.ok) {
      setMessage(`${result.message} (${result.tokenPreview})`);
      await load();
    } else {
      setError(result.message);
    }
  };

  const handleRemoveDevice = async (subId: string) => {
    try {
      await removePushSubscription(subId);
      await load();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const sendTestNotification = async () => {
    setError('');
    setMessage('');
    try {
      const res = await queueTestNotification(uid);
      if (res.status === 'scheduled') setMessage(res.message);
      else setError(res.message);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const markOpened = async (id: string) => {
    try {
      await markNotificationOpened(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const snooze = async (id: string) => {
    try {
      await snoozeNotification(id, prefs?.defaultSnoozeMinutes || 10);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-violet-700 to-indigo-700 text-white p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-300" /> Notification Center & FCM Settings
          </h2>
          <p className="text-sm text-violet-100 mt-1">
            Multi-device Firebase Cloud Messaging token registration, quiet hours, and Firestore notification history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleRegisterFCM} className="px-4 py-2 rounded-xl bg-white text-indigo-700 text-xs font-bold hover:bg-indigo-50 transition cursor-pointer">
            Enable Push ({browserPerm})
          </button>
          <button onClick={sendTestNotification} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-slate-900 text-xs font-bold hover:bg-amber-300 transition cursor-pointer">
            <Send className="w-3.5 h-3.5" /> Test Notification
          </button>
        </div>
      </div>

      {/* Honest FCM & Browser Sound Notice */}
      <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 p-4 flex gap-3 text-xs text-blue-900 dark:text-blue-200">
        <Info className="w-5 h-5 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
        <div className="space-y-1">
          <p>
            <strong>Firebase Cloud Messaging Status:</strong>{' '}
            {firebaseVapidKey
              ? `VAPID key detected · ${subs.length} registered device(s).`
              : 'VITE_FIREBASE_VAPID_KEY is not set yet. Generate a Web Push key in Firebase Console → Project Settings → Cloud Messaging and add it to .env.'}
          </p>
          <p>
            <strong>Closed-App Delivery Note:</strong> Browsers play OS-default sound/vibration when closed; sending real background pushes requires a server-side Firebase Admin SDK dispatcher reading <code>pushSubscriptions</code> and <code>notificationHistory</code>.
          </p>
        </div>
      </div>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}
      {message && <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-200">{message}</div>}

      {prefs && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Global Controls</h3>
            <label className="flex items-center justify-between text-sm">
              <span className="font-medium">Enable all notifications</span>
              <input type="checkbox" checked={prefs.enabled} onChange={(e) => updatePrefs({ enabled: e.target.checked })} className="w-4 h-4 accent-violet-600" />
            </label>
            <label className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-medium"><Volume2 className="w-4 h-4 text-violet-600" /> OS Notification Sound</span>
              <input type="checkbox" checked={prefs.soundEnabled} onChange={(e) => updatePrefs({ soundEnabled: e.target.checked })} className="w-4 h-4 accent-violet-600" />
            </label>
            <label className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-medium"><Vibrate className="w-4 h-4 text-violet-600" /> Device Vibration</span>
              <input type="checkbox" checked={prefs.vibrationEnabled} onChange={(e) => updatePrefs({ vibrationEnabled: e.target.checked })} className="w-4 h-4 accent-violet-600" />
            </label>
            <label className="flex items-center justify-between text-sm">
              <span className="font-medium">Repeat unacknowledged reminders</span>
              <input type="checkbox" checked={prefs.repeatReminder} onChange={(e) => updatePrefs({ repeatReminder: e.target.checked })} className="w-4 h-4 accent-violet-600" />
            </label>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Default snooze (minutes)</span>
              <input
                type="number"
                min={1}
                max={120}
                value={prefs.defaultSnoozeMinutes}
                onChange={(e) => {
                  const clamped = Math.max(1, Math.min(120, Math.round(Number(e.target.value) || 10)));
                  updatePrefs({ defaultSnoozeMinutes: clamped });
                }}
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
              />
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <label className="flex items-center justify-between text-sm">
                <span className="font-medium">Quiet hours</span>
                <input type="checkbox" checked={prefs.quietHoursEnabled} onChange={(e) => updatePrefs({ quietHoursEnabled: e.target.checked })} className="w-4 h-4 accent-violet-600" />
              </label>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="block text-slate-500 mb-1">Start</span>
                  <input type="time" value={prefs.quietHoursStart} onChange={(e) => updatePrefs({ quietHoursStart: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
                </div>
                <div>
                  <span className="block text-slate-500 mb-1">End</span>
                  <input type="time" value={prefs.quietHoursEnd} onChange={(e) => updatePrefs({ quietHoursEnd: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Category Preferences</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(Object.keys(CATEGORY_LABELS) as NotificationCategory[]).map((cat) => (
                <label key={cat} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs font-semibold">
                  <span>{CATEGORY_LABELS[cat]}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.categories[cat])}
                    onChange={(e) => updatePrefs({ categories: { ...prefs.categories, [cat]: e.target.checked } })}
                    className="w-4 h-4 accent-violet-600"
                  />
                </label>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Registered Devices */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-indigo-600" /> Registered Push Devices
        </h3>
        {subs.length === 0 ? (
          <p className="text-xs text-slate-500">No FCM tokens registered yet. Click &quot;Enable Push&quot; after configuring VITE_FIREBASE_VAPID_KEY.</p>
        ) : (
          <div className="space-y-2">
            {subs.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs">
                <div>
                  <span className="font-bold">{s.deviceName}</span> · <span className="text-slate-500">{s.platform}</span> · <code className="font-mono text-slate-500">{s.tokenPreview}</code>
                </div>
                <button onClick={() => handleRemoveDevice(s.id)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* History */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3">Notification History</h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No notifications logged yet. Schedule a reminder or send a test notification above.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.map((n) => (
              <div key={n.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {n.category.replace('_', ' ')} · Status: <strong className={n.status === 'sent' || n.status === 'opened' ? 'text-emerald-600' : n.status === 'failed' ? 'text-rose-600' : 'text-amber-600'}>{n.status}</strong> · {n.scheduledFor.slice(0, 16).replace('T', ' ')}
                  </div>
                  {n.errorMessage && <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">{n.errorMessage}</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => snooze(n.id)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer">Snooze</button>
                  {n.status !== 'opened' && (
                    <button onClick={() => markOpened(n.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
