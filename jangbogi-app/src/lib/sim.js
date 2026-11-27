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

// ---- 시장 안에서 돌아다니기
// 시장마다 평행한 통로 3줄(가로 160m)과 그 사이를 잇는 샛길 3개를 둔다. 어르신은 가게 앞에 멈춰 구경하다가
// 통로를 따라 다음 가게로 걷고(통로를 바꿀 땐 샛길로), 모이는 시간 전에 차 내린 곳으로 돌아와 모여 기다린다.
// 시각(tm)만 주면 위치가 나오도록 미리 일정표를 만든다(슬라이더로 앞뒤로 옮겨도 같은 위치).
const M_LAT = 1 / 111320, M_LON = 1 / 91000 // 1m당 위도·경도(부산 위도 기준)
const ALLEY_Y = [-22, 0, 22], CROSS_X = [-80, 0, 80], HALF = 75
const hash = (s) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261)
function rng(seed) { let s = seed || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// 통로를 따라가는 길(시장 기준 m 좌표). 통로가 다르면 가까운 샛길로 건너간다
function aislePath(a, b) {
  if (a.k === b.k) return [[a.x, ALLEY_Y[a.k]], [b.x, ALLEY_Y[b.k]]]
  const xc = CROSS_X.reduce((best, c) => (Math.abs(a.x - c) + Math.abs(c - b.x) < Math.abs(a.x - best) + Math.abs(best - b.x) ? c : best))
  return [[a.x, ALLEY_Y[a.k]], [xc, ALLEY_Y[a.k]], [xc, ALLEY_Y[b.k]], [b.x, ALLEY_Y[b.k]]]
}

// 한 사람(또는 같이 다니는 두 사람)의 장보기 일정표: [{t0, t1, from, to}] (from == to 면 멈춰 있음)
function shopPlan(seed, tStart, tEnd, meet) {
  const r = rng(seed); const speed = 14 + r() * 8 // m/분, 가게를 둘러보며 느릿느릿 걷는 걸음(50초 압축 재생에서도 걷는 게 보이게)
  const legs = []; let t = tStart; let at = { x: (r() - 0.5) * 6, k: 1 }; let p = [at.x, ALLEY_Y[1]]
  const walk = (pts) => { for (let i = 1; i < pts.length; i++) { const d = dist(pts[i - 1], pts[i]); if (d < 0.1) continue; legs.push({ t0: t, t1: t + d / speed, from: pts[i - 1], to: pts[i] }); t += d / speed } }
  const stay = (min) => { legs.push({ t0: t, t1: t + min, from: p, to: p }); t += min }
  const lenOf = (pts) => pts.reduce((s, q, i) => (i ? s + dist(pts[i - 1], q) : 0), 0)
  stay(1 + r() * 2) // 차에서 내려 잠깐 숨 고르기
  for (;;) {
    const next = { x: (r() * 2 - 1) * HALF, k: Math.floor(r() * 3) }
    const go = aislePath(at, next); const dwell = r() < 0.12 ? 12 + r() * 8 : 2 + r() * 5 // 가게 앞 구경, 가끔 국밥집·의자에서 오래 쉼
    const home = [...aislePath(next, { x: 0, k: 1 }), meet]
    if (t + lenOf(go) / speed + dwell + lenOf(home) / speed + 2 > tEnd) break
    walk(go); at = next; p = go[go.length - 1]; stay(dwell)
  }
  walk([...aislePath(at, { x: 0, k: 1 }), meet]) // 모이는 곳으로 돌아와 기다림
  p = meet; legs.push({ t0: t, t1: Infinity, from: p, to: p })
  return legs
}
const planAt = (legs, tm) => { const l = legs.find((g) => tm < g.t1) || legs[legs.length - 1]; return lerp(l.from, l.to, clamp((tm - l.t0) / (l.t1 - l.t0 || 1))) }

export function buildSim(cars) {
  const depot = [demo.depot.lat, demo.depot.lon]
  return cars.map((c) => {
    const mk = demo.places.find((p) => p.id === (c.place || demo.demo.place)); const market = [mk.lat, mk.lon] // 차마다 목적지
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
    // 시장 안 일정: 시장마다 통로 방향을 다르게 하고, 둘씩 짝(0·1, 3·4번)은 같은 길을 나란히 걷는다
    const th = (hash(c.place || demo.demo.place) % 180) * Math.PI / 180
    const toLL = ([x, y]) => [market[0] + (x * Math.sin(th) + y * Math.cos(th)) * M_LAT, market[1] + (x * Math.cos(th) - y * Math.sin(th)) * M_LON]
    const plans = []
    rs.forEach((r, i) => {
      if (i % 3 === 1) { plans.push({ legs: plans[i - 1].legs, off: [2.5, 3] }); return } // 0·1, 3·4번은 짝: 앞사람 곁에서 같이 걷고 같이 섬
      const ang = (i / rs.length) * Math.PI * 2; const meet = [Math.cos(ang) * 12, Math.sin(ang) * 9] // 모일 때 차 둘레에 둥글게 서기
      plans.push({ legs: shopPlan(hash(r.id + c.order.join()), arrive, c.gather - 4, meet), off: [0, (hash(r.id) % 3 - 1) * 1.2] })
    })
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
      if (tm < c.gather) { // 시장: 가게를 구경하며 통로를 따라 돌아다니다가 모이는 시간 전에 돌아옴
        const pl = plans[i]; const q = planAt(pl.legs, tm)
        return { pos: toLL([q[0] + pl.off[0], q[1] + pl.off[1]]), state: 'shop' }
      }
      if (tm < dp) return { pos: carPos(tm), state: 'car' }
      if (tm < dp + w) return { pos: lerp(r.board, r.home, clamp((tm - dp) / w)), state: 'walk' }
      return { pos: r.home, state: 'home' }
    }
    return { car: c, rs, carPos, onboard, resPos, start: c.depart, end, arrive, market }
  })
}
