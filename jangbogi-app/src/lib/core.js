import demo from '../data/demo.json'
import voiceList from '../data/voice.json'

export { demo }

// ---- 날짜: 반드시 로컬(한국) 기준. toISOString()은 UTC라 오전 9시 전에 하루 밀린다.
export const DEMO_MODE = true
export function today() {
  if (DEMO_MODE) { const [y, m, d] = demo.demo.today.split('-').map(Number); return new Date(y, m - 1, d) }
  const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate())
}
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const WD = ['일', '월', '화', '수', '목', '금', '토']
export const dayLabel = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}월 ${d.getDate()}일(${WD[d.getDay()]})` }
export const dayLong = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일` }
export function selectableDays() { // 내일 ~ 7일 뒤 (한 주, 요일이 한 번씩). 오늘은 고를 수 없다
  const t = today(); return Array.from({ length: 7 }, (_, i) => ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i + 1)))
}
// 분을 먼저 반올림해야 10:59.6 이 "10:60" 이 아니라 "11:00" 이 된다
export const hm = (min) => { const t = Math.round(min), h = Math.floor(t / 60), m = t % 60; return `${h}시${m ? ' ' + m + '분' : ''}` }
export const hhmm = (min) => { const t = Math.round(min); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }

export const SLOTS = { am: { label: '오전', range: '9시 ~ 13시' }, pm: { label: '오후', range: '13시 ~ 17시' } }
export const KINDS = { market: '전통시장', mart: '마트' }
export const placeById = (id) => demo.places.find((p) => p.id === id)
export const residentById = (id) => demo.residents.find((r) => r.id === id)
export const LIVE = demo.demo.liveUser
export const CAR_COLORS = ['#e8590c', '#1971c2', '#2f9e44', '#9c36b5', '#c2255c']
// 차마다 목적지가 다를 수 있다(tools/gen_multi.py). 목적지가 없으면 시연 조합의 장소
export const carPlace = (c) => placeById(c.place || demo.demo.place)

// 시연 조합인지 (하드코딩 결과가 있는 조합)
export const isDemoCombo = (b) => b && b.date === demo.demo.date && b.slot === demo.demo.slot && b.place === demo.demo.place

// 사용자의 배차 정보(시연 조합일 때만)
export function myRide(uid = LIVE) {
  const cars = demo.after
  for (let i = 0; i < cars.length; i++) {
    const k = cars[i].order.indexOf(uid)
    if (k >= 0) return { car: i + 1, color: CAR_COLORS[i], pickup: cars[i].pickups[k], gather: cars[i].gather, size: cars[i].order.length, plan: cars[i] }
  }
  return null
}

export function reminderText(b, uid = LIVE) {
  const ride = myRide(uid); const r = residentById(uid); const p = placeById(b.place)
  if (!ride) return `${dayLabel(b.date)} ${SLOTS[b.slot].label}, ${p.name} 가는 날이에요. 배차가 정해지면 다시 알려 드릴게요.`
  return `${dayLabel(b.date)} ${SLOTS[b.slot].label}, ${p.name} 가는 날이에요. ${hm(ride.pickup.carArrive)}쯤 동행자가 집 앞으로 모시러 갑니다. 차는 ${r.boardRoad} 길가에 서요(${ride.car}호차).`
}

// 운행이 끝났을 때 사용자 폰으로 보내는 감사 알림 (누르면 감사 편지 화면 /?view=thanks)
export const THANKS = { type: 'thanks', title: '[To Market Together] 잘 다녀오셨어요', body: '오늘도 이용해 주셔서 감사합니다. 눌러서 편지를 열어 보세요.', url: '/?view=thanks' }
export const isThanks = (m) => !!m && (m.type === 'thanks' || /[?&]view=thanks(&|$)/.test(m.url || ''))

// ---- 저장 (기기별 localStorage)
const K = 'hs4.'
export const store = {
  get: (k, d = null) => { try { const v = localStorage.getItem(K + k); return v == null ? d : JSON.parse(v) } catch { return d } },
  set: (k, v) => localStorage.setItem(K + k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(K + k),
}

// ---- 음성. 1순위: 미리 녹음한 TaemongTS 목소리(public/voice/*.mp3), 없으면 브라우저 TTS(Web Speech API)
// 크롬은 첫 터치 전 재생을 막으므로 "시작" 버튼 이후에만 호출
const VOICE = new Set(voiceList)
let voiceOn = false
let player = null
let queue = []
function playNext() {
  const id = queue.shift(); if (!id) return
  player.src = `/voice/${id}.mp3`
  player.play().catch(() => {})
}
export function enableVoice() {
  voiceOn = true
  if (!player) { player = new Audio(); player.preload = 'auto'; player.addEventListener('ended', () => setTimeout(playNext, 150)) }
  speak('')
}
// ids: 녹음 조각 이름 배열(이어서 재생). 하나라도 없으면 text를 브라우저 음성으로 읽음
export function say(ids, text) {
  if (!voiceOn) return
  const list = (ids || []).filter(Boolean)
  if (list.length && list.every((id) => VOICE.has(id))) {
    try { window.speechSynthesis && window.speechSynthesis.cancel() } catch { /* 무시 */ }
    player.pause(); queue = [...list]; playNext(); return
  }
  speak(text)
}
export function speak(text) {
  if (player) { player.pause(); queue = [] }
  if (!voiceOn || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    if (!text) return
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = 0.9
    const ko = window.speechSynthesis.getVoices().find((v) => v.lang && v.lang.startsWith('ko'))
    if (ko) u.voice = ko
    window.speechSynthesis.speak(u)
  } catch { /* 음성 실패는 무시 */ }
}
export const hasKoreanVoice = () => ('speechSynthesis' in window) && window.speechSynthesis.getVoices().some((v) => v.lang && v.lang.startsWith('ko'))

// ---- 기기 간 연동: 웹 푸시(Vercel 함수) + 같은 브라우저 탭끼리는 BroadcastChannel(개발·백업용)
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('hs4') : null
const listeners = new Set()
export function onMessage(fn) { listeners.add(fn); return () => listeners.delete(fn) }
const emit = (data) => listeners.forEach((fn) => fn(data))
if (bc) bc.onmessage = (e) => emit(e.data)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.kind === 'push') emit(e.data.data)
    if (e.data && e.data.kind === 'open') emit({ url: e.data.url, ...(e.data.data || {}), opened: true })
  })
}

// 서비스 워커가 남긴 감사 알림 표시(sw.js markThanks)를 읽고 지운다. 없으면 null, 있으면 { at, opened }
export async function takePendingThanks() {
  try {
    if (!('caches' in window)) return null
    const c = await caches.open('hs4-flags')
    const r = await c.match('/__hs4/pending-thanks')
    if (!r) return null
    const f = await r.json()
    await c.delete('/__hs4/pending-thanks')
    return Date.now() - (f.at || 0) < 12 * 3600 * 1000 ? f : null // 반나절 넘은 표시는 버림
  } catch { return null }
}

export async function send(to, payload) {
  const msg = { ...payload, to, sentAt: Date.now() }
  if (bc) bc.postMessage(msg)
  const secret = import.meta.env.VITE_PUSH_SECRET
  if (!secret) return { ok: false, reason: 'no-secret(local only)' }
  try {
    const r = await fetch('/api/notify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to, payload: msg, secret }) })
    return await r.json()
  } catch (e) { return { ok: false, reason: String(e) } }
}

// ---- 푸시 구독 (시연 전에 한 번: 구독 JSON을 Vercel 환경 변수 SUB_ADMIN / SUB_USER에 넣고 재배포)
const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))) }
export async function subscribePush() {
  const key = import.meta.env.VITE_VAPID_PUBLIC
  if (!key) throw new Error('VITE_VAPID_PUBLIC 환경 변수가 없어요')
  if (Notification.permission !== 'granted') { const p = await Notification.requestPermission(); if (p !== 'granted') throw new Error('알림이 허용되지 않았어요') }
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }))
  return JSON.stringify(sub)
}

// 알림·안내 음성 조각 이름
export function reminderIds(b) {
  if (isDemoCombo(b)) return ['rem_demo']
  return ['dc_' + b.date, 'rem_wait']
}
