/**
 * Push Notification Service Worker Extension for Mera Reminder
 * Handles Web Push & FCM background messages, respects OS sound/vibration settings,
 * and opens the relevant module on notification click.
 */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Mera Reminder',
    body: 'You have a scheduled reminder.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    url: '/',
    tag: 'mera-reminder-default',
    vibrate: [200, 100, 200],
    silent: false,
  };

  if (event.data) {
    try {
      const data = event.data.json();
      payload = {
        ...payload,
        ...(data.notification || data),
        url: data.data?.url || data.url || '/',
        tag: data.data?.idempotencyKey || data.tag || payload.tag,
        silent: data.silent === true,
        vibrate: data.vibrate === false ? undefined : [200, 100, 200],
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
      data: { url: payload.url, notificationId: payload.notificationId },
      actions: [
        { action: 'open', title: 'Open' },
        { action: 'snooze', title: 'Snooze 10m' },
      ],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';
  const notificationId = event.notification.data?.notificationId;

  if (event.action === 'snooze' && notificationId) {
    event.waitUntil(
      fetch(`/api/notifications/${notificationId}/snooze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes: 10 }),
      }).catch(() => undefined)
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NOTIFICATION_OPENED', url: targetUrl, notificationId });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
