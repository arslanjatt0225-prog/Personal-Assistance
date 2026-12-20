/**
 * Firebase Cloud Messaging (FCM) Background Service Worker for Mera Reminder.
 * Receives push notifications when the app is in the background or closed,
 * respects OS sound and vibration preferences, and handles click/snooze actions.
 */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Mera Reminder',
    body: 'You have a scheduled reminder.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'mera-reminder-fcm',
    url: '/',
    vibrate: [200, 100, 200],
    silent: false,
  };

  if (event.data) {
    try {
      const json = event.data.json();
      const notif = json.notification || {};
      const data = json.data || {};
      payload = {
        title: notif.title || data.title || payload.title,
        body: notif.body || data.body || payload.body,
        icon: notif.icon || payload.icon,
        badge: notif.badge || payload.badge,
        tag: data.idempotencyKey || notif.tag || payload.tag,
        url: data.url || '/',
        vibrate: data.vibrationEnabled === 'false' ? undefined : [200, 100, 200],
        silent: data.soundEnabled === 'false',
      };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      renotify: true,
      silent: payload.silent,
      vibrate: payload.vibrate,
      data: { url: payload.url },
      actions: [
        { action: 'open', title: 'Open' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const targetUrl = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'FCM_NOTIFICATION_OPENED', url: targetUrl });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
