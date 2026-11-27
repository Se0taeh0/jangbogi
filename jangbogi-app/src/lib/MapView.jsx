// 지도 래퍼. 1순위 카카오맵(VITE_KAKAO_JS_KEY), 키가 없거나 못 불러오면 Leaflet + OpenStreetMap으로 자동 전환.
// 화면 코드는 아래의 같은 사용법(group().marker/polyline/circle, fit, flyTo, flyToFit)만 쓴다.
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const KAKAO_KEY = import.meta.env.VITE_KAKAO_JS_KEY
const DASH = { shortdash: '4 4', dot: '2 10' } // 카카오 선 모양 이름 -> Leaflet dashArray

// ---- 카카오맵 SDK 불러오기 (한 번만). 도메인 미등록·카카오맵 사용 설정 꺼짐이면 SDK 요청이 실패한다.
let kakaoP = null
function loadKakao() {
  if (!KAKAO_KEY) return Promise.reject(new Error('VITE_KAKAO_JS_KEY 없음'))
  if (kakaoP) return kakaoP
  kakaoP = new Promise((resolve, reject) => {
    if (window.kakao && window.kakao.maps && window.kakao.maps.Map) return resolve(window.kakao)
    const timer = setTimeout(() => reject(new Error('시간 초과')), 8000)
    const s = document.createElement('script')
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_KEY)}&autoload=false`
    s.onerror = () => { clearTimeout(timer); reject(new Error('SDK 요청 실패(도메인 등록·카카오맵 사용 설정 확인)')) }
    s.onload = () => {
      if (!(window.kakao && window.kakao.maps)) { clearTimeout(timer); reject(new Error('SDK 없음')); return }
      window.kakao.maps.load(() => { clearTimeout(timer); resolve(window.kakao) })
    }
    document.head.appendChild(s)
  })
  kakaoP.catch((e) => console.warn('[지도] 카카오맵 대신 OpenStreetMap으로 표시:', e.message))
  return kakaoP
}

// ---- 이모지 동그라미 아이콘 (두 지도 공통 HTML)
export const emojiIcon = (emoji, { size = 30, bg = '#fff', border = '#333', label = '' } = {}) => ({
  size,
  html: `<div class="ei" style="width:${size}px;height:${size}px;background:${bg};border-color:${border};font-size:${Math.round(size * 0.6)}px">${emoji}${label !== '' ? `<b class="ei-l" style="background:${border}">${label}</b>` : ''}</div>`,
})

// ---- 카카오맵 구현
function kakaoMap(kakao, el, center, zoom) {
  const K = kakao.maps
  const LL = (p) => new K.LatLng(p[0], p[1])
  const level = (z) => Math.max(1, Math.min(14, 20 - z)) // Leaflet 줌 19 ≈ 카카오 레벨 1
  const map = new K.Map(el, { center: LL(center), level: level(zoom) })
  // 확대 막대는 큰 지도(담당자 화면)에만. 장보기 표의 작은 지도는 손가락으로 확대
  if (el.clientHeight >= 300) map.addControl(new K.ZoomControl(), K.ControlPosition.RIGHT)
  const bounds = (pts) => { const b = new K.LatLngBounds(); pts.forEach((p) => b.extend(LL(p))); return b }
  // Leaflet의 pad(비율)와 비슷하게 화면 가장자리 여백(px)으로 바꿈
  const padding = (pad) => { const f = pad / (1 + 2 * pad); const v = Math.round(el.clientHeight * f), h = Math.round(el.clientWidth * f); return [v, h, v, h] }
  const tipNode = (html, cls, [dx, dy] = [0, 0]) => {
    const d = document.createElement('div'); d.className = `kmap-tip ${cls || ''}`; d.innerHTML = html
    d.style.transform = `translate(${dx}px, ${dy}px)`; return d
  }
  const anchor = { top: [0.5, 1], bottom: [0.5, 0], right: [0, 0.5], left: [1, 0.5] }
  const hoverTip = (getPos, html) => {
    let t = null
    return {
      show() { t = new K.CustomOverlay({ position: getPos(), content: tipNode(html, '', [0, -18]), xAnchor: 0.5, yAnchor: 1, zIndex: 9999 }); t.setMap(map) },
      hide() { if (t) t.setMap(null); t = null },
    }
  }
  return {
    kind: 'kakao',
    group() {
      const items = []
      const add = (o) => { o.setMap(map); items.push(o); return o }
      return {
        marker(pos, icon, { z = 0, tip, label } = {}) {
          let cur = pos, last = icon.html
          const node = document.createElement('div'); node.className = 'emoji-icon kmap-marker'; node.innerHTML = icon.html
          const ov = add(new K.CustomOverlay({ position: LL(pos), content: node, xAnchor: 0.5, yAnchor: 0.5, zIndex: 10 + z }))
          let lab = null
          if (label) {
            const [xa, ya] = anchor[label.dir] || anchor.top
            lab = add(new K.CustomOverlay({ position: LL(pos), content: tipNode(label.text, label.cls, label.offset), xAnchor: xa, yAnchor: ya, zIndex: 11 + z }))
          }
          if (tip) { const h = hoverTip(() => LL(cur), tip); node.addEventListener('mouseenter', h.show); node.addEventListener('mouseleave', h.hide) }
          return {
            setPos(p) { cur = p; const l = LL(p); ov.setPosition(l); if (lab) lab.setPosition(l) },
            setIcon(ic) { if (ic.html !== last) { last = ic.html; node.innerHTML = ic.html } },
            setOpacity(o) { node.style.opacity = o; node.style.pointerEvents = o ? '' : 'none' },
          }
        },
        polyline(coords, { color, weight = 3, opacity = 1, dash } = {}) {
          add(new K.Polyline({ path: coords.map(LL), strokeColor: color, strokeWeight: weight, strokeOpacity: opacity, strokeStyle: dash || 'solid' }))
        },
        circle(c, radius, { color, fillOpacity = 0.2, weight = 1, tip } = {}) {
          const o = add(new K.Circle({ center: LL(c), radius, strokeWeight: weight, strokeColor: color, strokeOpacity: 1, fillColor: color, fillOpacity }))
          if (tip) { const h = hoverTip(() => LL(c), tip); K.event.addListener(o, 'mouseover', h.show); K.event.addListener(o, 'mouseout', h.hide) }
        },
        remove() { items.forEach((o) => o.setMap(null)); items.length = 0 },
      }
    },
    fit(pts, { pad = 0.05, maxZoom } = {}) {
      map.setBounds(bounds(pts), ...padding(pad))
      if (maxZoom != null && map.getLevel() < level(maxZoom)) map.setLevel(level(maxZoom))
    },
    // 확대와 이동을 동시에 애니메이션하면 카카오맵이 이동을 무시하므로, 중심을 먼저 옮기고 확대한다
    flyTo(c, z) { map.setCenter(LL(c)); map.setLevel(level(z), { animate: { duration: 500 } }) },
    flyToFit(pts, { pad = 0.05 } = {}) { map.setBounds(bounds(pts), ...padding(pad)) },
    resize() { const c = map.getCenter(); map.relayout(); map.setCenter(c) },
    destroy() { el.innerHTML = '' },
  }
}

// ---- Leaflet + OpenStreetMap 구현 (대비책)
function leafletMap(el, center, zoom) {
  const m = L.map(el, { zoomControl: true, attributionControl: true }).setView(center, zoom)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(m)
  const divIcon = (ic) => L.divIcon({ className: 'emoji-icon', html: ic.html, iconSize: [ic.size, ic.size], iconAnchor: [ic.size / 2, ic.size / 2] })
  return {
    kind: 'osm',
    group() {
      const g = L.layerGroup().addTo(m)
      return {
        marker(pos, icon, { z = 0, tip, label } = {}) {
          let last = icon.html
          const mk = L.marker(pos, { icon: divIcon(icon), zIndexOffset: z }).addTo(g)
          if (label) mk.bindTooltip(label.text, { permanent: true, direction: label.dir, offset: label.offset, className: label.cls })
          else if (tip) mk.bindTooltip(tip)
          return {
            setPos(p) { mk.setLatLng(p) },
            setIcon(ic) { if (ic.html !== last) { last = ic.html; mk.setIcon(divIcon(ic)) } },
            setOpacity(o) { mk.setOpacity(o) },
          }
        },
        polyline(coords, { color, weight = 3, opacity = 1, dash } = {}) {
          L.polyline(coords, { color, weight, opacity, dashArray: DASH[dash], lineCap: 'round' }).addTo(g)
        },
        circle(c, radius, { color, fillOpacity = 0.2, weight = 1, tip } = {}) {
          const o = L.circle(c, { radius, color, fillOpacity, weight }).addTo(g)
          if (tip) o.bindTooltip(tip)
        },
        remove() { g.remove() },
      }
    },
    fit(pts, { pad = 0.05, maxZoom } = {}) { m.fitBounds(L.latLngBounds(pts).pad(pad), maxZoom != null ? { maxZoom } : {}) },
    flyTo(c, z) { m.flyTo(c, z, { duration: 1 }) },
    flyToFit(pts, { pad = 0.05 } = {}) { m.flyToBounds(L.latLngBounds(pts).pad(pad), { duration: 1 }) },
    resize() { m.invalidateSize() },
    destroy() { m.remove() },
  }
}

// 지도는 비동기로 준비되므로(카카오 SDK 로딩) map 상태가 생긴 뒤에 그린다: useEffect(() => { if (!map) return ... }, [map, ...])
export function useMap(center, zoom = 16) {
  const ref = useRef(null)
  const [map, setMap] = useState(null)
  useEffect(() => {
    let alive = true, api = null, ro = null
    const start = (kakao) => {
      const el = ref.current
      if (!alive || !el) return
      try { api = kakao ? kakaoMap(kakao, el, center, zoom) : leafletMap(el, center, zoom) } catch (e) {
        console.warn('[지도] 카카오맵 생성 실패, OpenStreetMap으로 표시:', e); el.innerHTML = ''; api = leafletMap(el, center, zoom)
      }
      // 숨겨진 탭에서 만들어진 지도가 회색으로 깨지지 않게
      ro = new ResizeObserver(() => api.resize()); ro.observe(el)
      setMap(api)
    }
    loadKakao().then(start, () => start(null))
    return () => { alive = false; if (ro) ro.disconnect(); if (api) api.destroy() }
  }, [])
  return [ref, map]
}
