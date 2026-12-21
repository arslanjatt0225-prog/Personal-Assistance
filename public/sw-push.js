// Standard Web Push handler loaded by the Mera Reminder PWA service worker.
// Contains zero secrets and zero third-party SDK dependencies.

self.addEventListener('push', function (event) {
  let payload = {
    title: 'Mera Reminder',
    body: 'You have a scheduled reminder.',
    url: '/',
    tag: 'mera-reminder',
    requireInteraction: false,
    vibrate: [180, 90, 180],
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'mera-reminder',
    data: { url: sanitizePushUrl(payload.url) },
    vibrate: payload.vibrate,
    requireInteraction: Boolean(payload.requireInteraction),
  };

  event.waitUntil(self.registration.showNotification(payload.title || 'Mera Reminder', options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const targetUrl = sanitizePushUrl(event.notification?.data?.url);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && targetUrl !== '/') {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

function sanitizePushUrl(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '/';
  if (raw.startsWith('//')) return '/';
  return raw;
}
