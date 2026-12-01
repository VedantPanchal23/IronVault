const CACHE = 'ironvault-v2-shell-1'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.includes('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request)
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE)
          cache.put(request, fresh.clone()).catch(() => {})
        }
        return fresh
      } catch {
        return (await caches.match(request)) || (await caches.match('./index.html')) || Response.error()
      }
    })())
    return
  }

  if (/\.(js|css|svg|png|json|woff2?)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request)
      if (cached) return cached
      const fresh = await fetch(request)
      if (fresh && fresh.ok) {
        const cache = await caches.open(CACHE)
        cache.put(request, fresh.clone()).catch(() => {})
      }
      return fresh
    })())
  }
})

self.addEventListener('push', event => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : '' }
  }
  const title = payload.title || 'IronVault'
  const options = {
    body: payload.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: payload.tag || 'ironvault-alert',
    renotify: true,
    data: { url: payload.url || './' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const targetUrl = new URL(event.notification?.data?.url || './', self.registration.scope).href
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of clients) {
      if ('focus' in c) return c.focus()
    }
    return self.clients.openWindow(targetUrl)
  })())
})
