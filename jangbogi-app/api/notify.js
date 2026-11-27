// Vercel 서버리스 함수: 정해진 기기(관리자 노트북 / 사용자 폰)로 웹 푸시를 보낸다.
// 필요한 환경 변수: VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT(mailto:...), SUB_ADMIN, SUB_USER(구독 JSON), PUSH_SECRET
import * as webpush from 'web-push' // v4는 default export가 없음

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const { to, payload, secret } = req.body || {}
  if (!process.env.PUSH_SECRET || secret !== process.env.PUSH_SECRET) return res.status(403).json({ error: 'secret' })
  const subRaw = to === 'admin' ? process.env.SUB_ADMIN : to === 'user' ? process.env.SUB_USER : null
  if (!subRaw) return res.status(400).json({ error: 'no subscription for ' + to })
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:hs4@example.com', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE)
    const r = await webpush.sendNotification(JSON.parse(subRaw), JSON.stringify(payload || {}), { TTL: 600, urgency: 'high' })
    return res.status(200).json({ ok: true, status: r.statusCode })
  } catch (e) {
    return res.status(500).json({ error: String(e && e.statusCode ? e.statusCode + ' ' + e.body : e) })
  }
}
