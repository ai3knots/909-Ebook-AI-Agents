/* Dashboard service worker: shows Web Push alerts even when no dashboard tab is open. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'New alert';
  const options = {
    body: data.body || '',
    icon: data.icon || '/3knots-icon.png',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag && data.renotify),
    data: { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.location.origin));
      if (!open) return self.clients.openWindow(target);
      return open.focus().then((focused) => (focused && focused.navigate ? focused.navigate(target) : focused));
    })
  );
});
