/* Service worker: precache + web push (injectManifest) */
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

// 감사 알림은 화면이 잠들어 있어(폰 잠금, 앱이 뒤에 있음) 메시지를 못 받아도 놓치지 않게 표시를 남긴다.
// 화면이 다시 보일 때 core.js 의 takePendingThanks() 가 읽고 지운다. opened: 알림을 눌렀는지
const FLAG_CACHE = 'hs4-flags'
const FLAG_URL = '/__hs4/pending-thanks'
const isThanks = (d, url) => (!!d && d.type === 'thanks') || /[?&]view=thanks(&|$)/.test(url || '')
const markThanks = async (opened) => {
  try {
    const c = await caches.open(FLAG_CACHE)
    await c.put(FLAG_URL, new Response(JSON.stringify({ at: Date.now(), opened }), { headers: { 'content-type': 'application/json' } }))
  } catch { /* 표시를 못 남겨도 알림은 띄운다 */ }
}

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { title: 'To Market Together · 같이 장보러 가요', body: event.data && event.data.text() } }
  const title = data.title || 'To Market Together · 같이 장보러 가요'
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
    if (isThanks(data, data.url)) await markThanks(false)
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    list.forEach((c) => c.postMessage({ kind: 'push', data }))
    await self.registration.showNotification(title, options)
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil((async () => {
    if (isThanks(event.notification.data && event.notification.data.payload, url)) await markThanks(true)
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
