// 운행 시뮬레이션 계산: 시각(분) -> 차·어르신 위치
import { demo, residentById } from './core'

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2

function splitIdx(coords, waypoints) {
  const idx = [0]; let from = 0
  for (let w = 1; w < waypoints.length; w++) {
    let best = from, bd = Infinity
    for (let i = from; i < coords.length; i++) { const dd = d2(coords[i], waypoints[w]); if (dd < bd) { bd = dd; best = i } }
    idx.push(best); from = best
  }
  idx[idx.length - 1] = coords.length - 1
  return idx
}

function along(coords, a, b, f) {
  if (b <= a) return coords[a]
  const seg = []; let tot = 0
  for (let i = a; i < b; i++) { const l = Math.sqrt(d2(coords[i], coords[i + 1])); seg.push(l); tot += l }
  let t = f * tot
  for (let i = a; i < b; i++) {
    const l = seg[i - a]
    if (t <= l || i === b - 1) { const g = l ? Math.min(1, t / l) : 0; return [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * g, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * g] }
    t -= l
  }
  return coords[b]
}
const lerp = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]
const clamp = (x) => Math.max(0, Math.min(1, x))

export function buildSim(cars) {
  const depot = [demo.depot.lat, demo.depot.lon]
  const mk = demo.places.find((p) => p.id === demo.demo.place); const market = [mk.lat, mk.lon]
  return cars.map((c) => {
    const rs = c.order.map(residentById)
    const svc = rs.map((r) => r.walkMin * 2 + 2)
    const goIdx = splitIdx(c.go.coords, [depot, ...rs.map((r) => r.board), market])
    const backRs = [...rs].reverse(); const backSvc = [...svc].reverse()
    const backIdx = splitIdx(c.back.coords, [market, ...backRs.map((r) => r.board), depot])
    // 구간 목록: drive(coords, a, b, t0, t1) / wait(pos, t0, t1)
    const segs = []
    let t = c.depart
    c.go.legs.forEach((sec, k) => {
      const t1 = t + sec / 60; segs.push({ kind: 'drive', path: c.go.coords, a: goIdx[k], b: goIdx[k + 1], t0: t, t1 }); t = t1
      if (k < rs.length) { segs.push({ kind: 'wait', pos: rs[k].board, t0: t, t1: t + svc[k], pick: rs[k].id }); t += svc[k] }
    })
    const arrive = t
    t = c.gather
    segs.push({ kind: 'wait', pos: market, t0: arrive, t1: t })
    c.back.legs.forEach((sec, k) => {
      const t1 = t + sec / 60; segs.push({ kind: 'drive', path: c.back.coords, a: backIdx[k], b: backIdx[k + 1], t0: t, t1 }); t = t1
      if (k < backRs.length) { segs.push({ kind: 'wait', pos: backRs[k].board, t0: t, t1: t + backSvc[k], drop: backRs[k].id }); t += backSvc[k] }
    })
    const end = t
    const pickAt = {}; const dropAt = {}
    segs.forEach((s) => { if (s.pick) pickAt[s.pick] = s.t0; if (s.drop) dropAt[s.drop] = s.t0 })
    function carPos(tm) {
      if (tm <= segs[0].t0) return depot
      for (const s of segs) {
        if (tm <= s.t1) return s.kind === 'wait' ? s.pos : along(s.path, s.a, s.b, clamp((tm - s.t0) / (s.t1 - s.t0 || 1)))
      }
      return depot
    }
    function onboard(tm) {
      return rs.filter((r) => { const w = r.walkMin; return tm >= pickAt[r.id] + w + 2 + w && (tm < arrive || (tm >= c.gather && tm < dropAt[r.id])) }).length
    }
    function resPos(r, i, tm) {
      const w = r.walkMin; const p0 = pickAt[r.id]; const dp = dropAt[r.id]
      if (tm < p0 + w + 2) return { pos: r.home, state: 'home' }
      if (tm < p0 + 2 * w + 2) return { pos: lerp(r.home, r.board, clamp((tm - p0 - w - 2) / w)), state: 'walk' }
      if (tm < arrive) return { pos: carPos(tm), state: 'car' }
      if (tm < c.gather) { // 시장: 흩어졌다가 모이는 시간에 다시 모임. 둘씩 짝지어 같이 다니는 분도 있음
        const pair = Math.floor(i / 2); const ang = (pair * 2.1 + (i % 2) * 0.35) + (tm - arrive) / 25
        const rad = 0.0009 * Math.sin(clamp((tm - arrive) / 6) * Math.PI / 2) * (1 - clamp((tm - (c.gather - 8)) / 8))
        return { pos: [market[0] + rad * Math.cos(ang), market[1] + rad * 1.2 * Math.sin(ang)], state: 'shop' }
      }
      if (tm < dp) return { pos: carPos(tm), state: 'car' }
      if (tm < dp + w) return { pos: lerp(r.board, r.home, clamp((tm - dp) / w)), state: 'walk' }
      return { pos: r.home, state: 'home' }
    }
    return { car: c, rs, carPos, onboard, resPos, start: c.depart, end, arrive }
  })
}
