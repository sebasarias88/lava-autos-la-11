/*
 * Service worker. Bump VERSION on every change.
 * - Pages: network first, saved copy when offline (the whole app keeps working to register cars), /offline.html as last resort.
 * - Hashed assets (/assets/*): cache first (their names change when they change).
 * - Never touches /api (always live data; offline jobs wait in the app's outbox).
 * - Push: shows the notifications.
 */
const VERSION = 'v1'
const CACHE = `la11-${VERSION}`
const CORE = ['/', '/offline.html', '/icon-192.png', '/manifest.webmanifest']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/media/')) {
    event.respondWith(
      caches.match(req).then(
        hit =>
          hit ||
          fetch(req).then(res => {
            if (res.ok && url.pathname.startsWith('/assets/')) caches.open(CACHE).then(c => c.put(req, res.clone()))
            return res
          }),
      ),
    )
    return
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          // Single-page app: one saved copy of index.html serves every route offline.
          if (res.ok) caches.open(CACHE).then(c => c.put('/', res.clone()))
          return res
        })
        .catch(() => caches.match('/').then(hit => hit || caches.match('/offline.html'))),
    )
  }
})

self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'Lava Autos La 11', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Lava Autos La 11', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || undefined,
      renotify: !!data.tag,
      vibrate: [120, 60, 120],
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate(url).catch(() => {})
          return c.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
