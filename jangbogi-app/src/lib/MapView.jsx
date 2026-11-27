// 지도 래퍼. 지금은 Leaflet + OpenStreetMap(키 불필요). 카카오 키가 나오면 이 파일만 카카오맵으로 교체한다.
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export function useLeaflet(center, zoom = 16) {
  const ref = useRef(null)
  const mapRef = useRef(null)
  useEffect(() => {
    if (!ref.current || mapRef.current) return
    const m = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView(center, zoom)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
    }).addTo(m)
    mapRef.current = m
    // 숨겨진 탭에서 만들어진 지도가 회색으로 깨지지 않게
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(ref.current)
    return () => { ro.disconnect(); m.remove(); mapRef.current = null }
  }, [])
  return [ref, mapRef]
}

export const emojiIcon = (emoji, { size = 30, bg = '#fff', border = '#333', label = '' } = {}) =>
  L.divIcon({
    className: 'emoji-icon',
    html: `<div class="ei" style="width:${size}px;height:${size}px;background:${bg};border-color:${border};font-size:${Math.round(size * 0.6)}px">${emoji}${label !== '' ? `<b class="ei-l" style="background:${border}">${label}</b>` : ''}</div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  })

export { L }
