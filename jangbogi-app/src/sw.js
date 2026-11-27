/* Service worker: precache + web push (injectManifest) */
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { title: '같이 장보러 가요', body: event.data && event.data.text() } }
  const title = data.title || '같이 장보러 가요'
  const options = {
    body: data.body || '',
    tag: data.type || 'hs4',
    renotify: true,
    requireInteraction: data.type === 'apply',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/', payload: data },
  }
  event.waitUntil((async () => {
    // 열린 화면이 있으면 화면에도 바로 전달 (관리자 배너, 사용자 탑승 안내)
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    list.forEach((c) => c.postMessage({ kind: 'push', data }))
    await self.registration.showNotification(title, options)
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of list) {
      if ('focus' in c) {
        c.postMessage({ kind: 'open', url, data: event.notification.data && event.notification.data.payload })
        return c.focus()
      }
    }
    return self.clients.openWindow(url)
  })())
})
