// Online-first. Only the explicit offline package may supply fallback responses.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return
  const home =
    request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')
  if (
    !home &&
    !/^\/(?:art\/|studio\/|_next\/static\/|taste-(192|512)\.png$|apple-touch-icon\.png$|favicon\.svg$|manifest\.webmanifest$)/.test(
      url.pathname,
    )
  )
    return
  event.respondWith(
    fetch(request).catch(async (error) => {
      const index = await caches.match('/offline-current', { cacheName: 'td-offline-index' })
      if (!index) throw error
      const id = await index.text()
      if (!/^td-static-[a-f0-9]{20}$/.test(id)) throw error
      const response = await caches.match(home ? '/offline-shell.html' : url.pathname, {
        cacheName: id,
      })
      if (!response) throw error
      return response
    }),
  )
})
