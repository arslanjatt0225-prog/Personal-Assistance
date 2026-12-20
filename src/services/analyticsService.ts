import { logEvent } from 'firebase/analytics';
import { getAnalyticsInstance } from '../lib/firebase.ts';

export async function trackEvent(name: string, params?: Record<string, string | number | boolean>) {
  try {
    const analytics = await getAnalyticsInstance();
    if (!analytics) return;
    logEvent(analytics, name, params);
  } catch {
    // Analytics must never interrupt user workflows
  }
}
