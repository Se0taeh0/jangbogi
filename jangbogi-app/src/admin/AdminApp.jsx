import { useEffect, useMemo, useRef, useState } from 'react'
import {
  demo, LIVE, CAR_COLORS, SLOTS, dayLabel, placeById, residentById, hhmm, store, send, onMessage, reminderText, carPlace, THANKS,
} from '../lib/core'
import { useMap, emojiIcon } from '../lib/MapView'
import { buildSim } from '../lib/sim'

const DEPOT = [demo.depot.lat, demo.depot.lon]
const GRAY = '#868e96'
// 차들이 가는 목적지(중복 없이). 차마다 다른 시장으로 갈 수 있다
const destsOf = (cars) => [...new Map(cars.map((c) => { const p = carPlace(c); return [p.id, p] })).values()]
const destTitle = (cars) => { const ds = destsOf(cars); return ds.length === 1 ? ds[0].name : `${ds.map((p) => p.name).join(' · ')}` }

function baseLayers(g, cars) {
  g.marker(DEPOT, emojiIcon('🏢', { size: 34, bg: '#e7f5ff', border: '#1864ab' }), { tip: `출발지 · ${demo.depot.name}` })
  destsOf(cars).forEach((p) => {
    const i = cars.findIndex((c) => carPlace(c).id === p.id)
    const col = destsOf(cars).length > 1 ? CAR_COLORS[i] : '#d9480f' // 목적지가 여럿이면 그 차 색으로 테두리
    g.marker([p.lat, p.lon], emojiIcon(p.kind === 'mart' ? '🛍️' : '🏮', { size: 38, bg: '#fff4e6', border: col }), { label: { text: p.name, dir: 'right', offset: [16, 0] } })
  })
}

// ---------------- 배차 화면
function Dispatch({ applied }) {
  const [ref, map] = useMap([35.127, 129.040], 15)
  const [phase, setPhase] = useState('idle') // idle | shuffling | done
  const [shuffle, setShuffle] = useState(null)
  const cars = applied ? demo.after : demo.before
  const people = useMemo(() => demo.residents.filter((r) => applied || r.id !== LIVE), [applied])

  function run() {
    setPhase('shuffling'); let n = 0
    const tick = () => {
      const ids = people.map((r) => r.id).sort(() => Math.random() - 0.5)
      const groups = []; let i = 0
      while (i < ids.length) { const size = Math.random() < 0.5 ? 5 : 6; groups.push(ids.slice(i, i + size)); i += size }
      setShuffle(groups); n++
      if (n < 9) setTimeout(tick, 330); else setTimeout(() => { setShuffle(null); setPhase('done') }, 400)
    }
    tick()
  }
  useEffect(() => { if (applied) run(); else setPhase('idle') }, [applied])

  useEffect(() => {
    if (!map) return
    const g = map.group()
    baseLayers(g, cars)
    const colorOf = {}; const numOf = {}
    if (phase === 'done') cars.forEach((c, i) => c.order.forEach((id, k) => { colorOf[id] = CAR_COLORS[i]; numOf[id] = k + 1 }))
    if (phase === 'shuffling' && shuffle) shuffle.forEach((grp, i) => grp.forEach((id) => { colorOf[id] = CAR_COLORS[i % CAR_COLORS.length] }))
    if (phase === 'done') cars.forEach((c, i) => g.polyline(c.go.coords, { color: CAR_COLORS[i], weight: 5, opacity: 0.85 }))
    people.forEach((r) => {
      const col = colorOf[r.id] || GRAY
      const isLive = r.id === LIVE
      g.polyline([r.home, r.board], { color: col, weight: 2, dash: 'shortdash' })
      g.marker(r.board, emojiIcon('', { size: 12, bg: col, border: col }))
      g.marker(r.home, emojiIcon(isLive ? '👵' : '🧓', { size: isLive ? 38 : 30, bg: '#fff', border: col, label: numOf[r.id] || '' }),
        { z: isLive ? 1000 : 0, tip: `${r.name} · ${r.addr}<br>차까지 ${r.walkM}m` })
    })
    // 배차가 끝나면 모든 차의 경로(목적지 포함)가 한 화면에 보이게
    if (phase === 'done') map.fit([...cars.flatMap((c) => c.go.coords), ...people.map((r) => r.home)], { pad: 0.05 })
    return () => g.remove()
  }, [map, phase, shuffle, cars, people])

  return (
    <div className="split">
      <div ref={ref} className="map" />
      <aside className="panel">
        <h3>{dayLabel(demo.demo.date)} {SLOTS[demo.demo.slot].label} · {destTitle(cars)}</h3>
        <p>신청 <b>{people.length}명</b> · 승합차 {cars.length}대 (한 차 최대 6명)</p>
        <button className="btn primary" onClick={run} disabled={phase === 'shuffling'}>{phase === 'shuffling' ? '배정 중…' : phase === 'done' ? '🔄 배차 다시 계산' : '🚐 배차하기'}</button>
        {phase === 'shuffling' && <p className="muted">가까운 사람끼리 묶는 조합을 비교하는 중…</p>}
        {phase === 'done' && cars.map((c, i) => (
          <div key={i} className="carbox" style={{ borderColor: CAR_COLORS[i] }}>
            <b style={{ color: CAR_COLORS[i] }}>{i + 1}호차 · {c.order.length}명 → {carPlace(c).name}</b>
            <div>출발 {hhmm(c.depart)} · 첫 픽업 {hhmm(c.pickups[0].carArrive)} · 도착 {hhmm(c.arriveMarket)}</div>
            <div>모이는 시간 {hhmm(c.gather)} · 마지막 하차 {hhmm(c.lastDrop)}</div>
            <ol>{c.order.map((id, k) => { const r = residentById(id); return <li key={id} className={id === LIVE ? 'live' : ''}>{r.name} <small>{hhmm(c.pickups[k].carArrive)} · {r.boardRoad}</small></li> })}</ol>
            <small className="muted">{c.orderBy === 'bruteforce' ? `✓ ${c.orderCount}가지 순서 전수 비교로 정함` : c.ortoolsOptimal ? '✓ 720가지 순서 전수 비교와 일치' : '전수 비교 순서로 교체됨'}</small>
          </div>
        ))}
        <p className="muted tiny">경로·시간: OSRM(OpenStreetMap) 미리 계산 · 배차: OR-Tools 묶음 + 태우는 순서 전수 비교 · 시연용 가상 인물</p>
      </aside>
    </div>
  )
}

// ---------------- 운행 시뮬레이션
const T0 = 8 * 60 + 50, T1 = 13 * 60 + 5, DURATION = 50 // 실제 4시간 남짓 -> 50초
function Simulation({ applied }) {
  const [ref, map] = useMap([35.129, 129.043], 15)
  const sims = useMemo(() => buildSim(applied ? demo.after : demo.before), [applied])
  const [tm, setTm] = useState(T0)
  const [playing, setPlaying] = useState(false)
  const [fast, setFast] = useState(false) // 2배속
  const [thanks, setThanks] = useState(null) // 감사 알림 보낸 결과
  // 감사 알림은 '운행 시작'으로 재생해 끝까지 간 운행에만, 운행마다 한 번. armed: 운행 시작을 눌렀고 아직 안 보냄
  const run = useRef({ id: 0, armed: false })
  const marks = useRef(null)
  useEffect(() => {
    if (!map) return
    const g = map.group(); baseLayers(g, sims.map((s) => s.car))
    sims.forEach((s, i) => g.polyline(s.car.go.coords, { color: CAR_COLORS[i], weight: 3, opacity: 0.35 }))
    const cars = sims.map((s, i) => g.marker(DEPOT, emojiIcon('🚐', { size: 36, bg: '#fff', border: CAR_COLORS[i], label: 0 }), { z: 2000 }))
    const people = sims.map((s, i) => s.rs.map((r) => g.marker(r.home, emojiIcon(r.id === LIVE ? '👵' : '🧓', { size: 24, bg: '#fff', border: CAR_COLORS[i] }), { z: 500, tip: r.name })))
    marks.current = { cars, people }
    map.fit(sims.flatMap((s) => s.car.go.coords), { pad: 0.05 })
    return () => { g.remove(); marks.current = null }
  }, [map, sims])
  useEffect(() => {
    if (!marks.current) return
    sims.forEach((s, i) => {
      const n = s.onboard(tm)
      marks.current.cars[i].setPos(s.carPos(tm))
      marks.current.cars[i].setIcon(emojiIcon('🚐', { size: 36, bg: '#fff', border: CAR_COLORS[i], label: n }))
      s.rs.forEach((r, k) => {
        const st = s.resPos(r, k, tm); const mk = marks.current.people[i][k]
        mk.setPos(st.pos); mk.setOpacity(st.state === 'car' ? 0 : 1)
      })
    })
  }, [map, tm, sims])
  useEffect(() => {
    if (!playing) return
    let raf, last = performance.now()
    const step = (now) => {
      const dt = (now - last) / 1000; last = now
      setTm((t) => { const nt = t + dt * (fast ? 2 : 1) * (T1 - T0) / DURATION; if (nt >= T1) { setPlaying(false); return T1 } return nt })
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, fast]) // 재생 중에 2배속을 바꾸면 그 시각부터 빠르기만 바뀜
  // 재생이 끝(T1)에 닿으면 사용자 폰으로 감사 알림. 처음부터·손으로 옮기기는 armed를 꺼서 보내지 않는다
  useEffect(() => {
    if (tm < T1 || !run.current.armed) return
    run.current.armed = false // 다시 그려지거나 이 effect가 또 돌아도 한 번만
    const id = run.current.id
    send('user', THANKS).then((r) => {
      if (run.current.id !== id) return // 그새 새 운행을 시작했으면 지난 결과는 띄우지 않음
      setThanks(r && r.ok ? '보냈어요 ✓' : `같은 브라우저 탭으로만 전달됨 (${(r && (r.reason || r.error)) || '푸시 미설정'})`)
    })
  }, [tm])
  const startRun = () => { run.current = { id: run.current.id + 1, armed: true }; setThanks(null) }
  const cancelRun = () => { run.current = { id: run.current.id + 1, armed: false }; setThanks(null) }
  // 장보기 시간에는 시장을 가까이 비춰 돌아다니는 모습을 보여 줌. 목적지가 여럿이면 1호차 시장부터 차례로
  const shopStart = Math.max(...sims.map((s) => s.arrive)) + 3, shopEnd = Math.min(...sims.map((s) => s.car.gather)) - 3
  const markets = useMemo(() => [...new Map(sims.map((s) => [s.market.join(), { pos: s.market, name: carPlace(s.car).name }])).values()], [sims])
  const focus = tm >= shopStart && tm < shopEnd ? Math.min(markets.length - 1, Math.floor((tm - shopStart) / ((shopEnd - shopStart) / markets.length))) : -1
  useEffect(() => {
    if (!map) return
    if (focus >= 0) map.flyTo(markets[focus].pos, 18)
    else map.flyToFit(sims.flatMap((s) => s.car.go.coords), { pad: 0.05 })
  }, [map, focus])
  const phase = tm < 9 * 60 ? '출발 준비' : tm < Math.max(...sims.map((s) => s.arrive)) ? '모시러 가는 중' : tm < Math.min(...sims.map((s) => s.car.gather)) ? '장보기 · 이웃과 함께' + (focus >= 0 && markets.length > 1 ? ` (${markets[focus].name})` : '') : tm < 13 * 60 ? '모셔다 드리는 중' : '운행 끝'
  return (
    <div className="split">
      <div ref={ref} className="map" />
      <aside className="panel">
        <div className="clock">{hhmm(tm)}</div>
        <p className="phase">{phase}</p>
        <div className="row">
          <button className="btn primary" onClick={() => { if (!playing) startRun(); if (tm >= T1) setTm(T0); setPlaying((p) => !p) }}>{playing ? '⏸ 멈춤' : '▶ 운행 시작'}</button>
          <button className="btn" onClick={() => { cancelRun(); setPlaying(false); setTm(T0) }}>⏮ 처음부터</button>
        </div>
        <div className="row speed">
          <button className="btn toggle" aria-pressed={fast} onClick={() => setFast((f) => !f)}>2배속</button>
        </div>
        <input type="range" min={T0} max={T1} step={1} value={tm} onChange={(e) => { cancelRun(); setPlaying(false); setTm(Number(e.target.value)) }} />
        {thanks && <p className="sim-sent" role="status">감사 알림: {thanks}</p>}
        {sims.map((s, i) => (
          <div key={i} className="carbox" style={{ borderColor: CAR_COLORS[i] }}>
            <b style={{ color: CAR_COLORS[i] }}>{i + 1}호차</b> → {carPlace(s.car).name} · 탑승 {s.onboard(tm)} / {s.rs.length}명
          </div>
        ))}
        <p className="muted tiny">실제 약 4시간(8:50~13:05)을 {fast ? DURATION / 2 : DURATION}초로 재생 · 끝까지 재생하면 사용자 폰으로 감사 알림 · 돌아올 때는 태운 순서의 역순으로 내려 드림</p>
      </aside>
    </div>
  )
}

// ---------------- 수요 지도 (가상 4주 누적)
function Demand() {
  const [ref, map] = useMap([35.127, 129.040], 15)
  const hist = useMemo(() => demo.residents.map((r, i) => ({ r, n: 2 + ((i * 7) % 9) })), [])
  const roads = useMemo(() => { const m = {}; hist.forEach(({ r, n }) => { m[r.boardRoad] = (m[r.boardRoad] || 0) + n }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5) }, [hist])
  const placeCnt = useMemo(() => demo.places.map((p, i) => [p, [41, 18, 12, 9, 7, 15, 6, 11, 8][i] || 5]).sort((a, b) => b[1] - a[1]), [])
  useEffect(() => {
    if (!map) return
    const g = map.group()
    const max = Math.max(...hist.map((h) => h.n))
    hist.forEach(({ r, n }) => {
      const f = n / max
      g.circle(r.home, 40 + 110 * f, { color: f > 0.7 ? '#c92a2a' : f > 0.4 ? '#f08c00' : '#fab005', fillOpacity: 0.35, weight: 1, tip: `${r.boardRoad} · ${n}건` })
    })
    return () => g.remove()
  }, [map, hist])
  return (
    <div className="split">
      <div ref={ref} className="map" />
      <aside className="panel">
        <h3>최근 4주 신청 (가상)</h3>
        <h4>골목별 TOP 5</h4>
        <ol>{roads.map(([k, v]) => <li key={k}>{k} <b>{v}건</b></li>)}</ol>
        <h4>장소별 신청</h4>
        <ul className="bars">{placeCnt.map(([p, n]) => <li key={p.id}><span>{p.kind === 'market' ? '🏮' : '🏬'} {p.name}</span><i style={{ width: n * 3 }} />{n}</li>)}</ul>
        <p className="muted tiny">원이 크고 붉을수록 신청이 많은 곳 · 시연용 가상 데이터</p>
      </aside>
    </div>
  )
}

export default function AdminApp({ onLogout }) {
  const [tab, setTab] = useState('dispatch')
  const [applied, setApplied] = useState(() => store.get('admin.applied', false))
  const [banner, setBanner] = useState(null)
  const [sent, setSent] = useState(null)
  function apply(msg) {
    store.set('admin.applied', true); setApplied(true); setTab('dispatch')
    const r = residentById(LIVE)
    setBanner(msg && msg.body ? msg.body : `${r.name} 어르신 · ${dayLabel(demo.demo.date)} ${SLOTS[demo.demo.slot].label} ${placeById(demo.demo.place).name}`)
  }
  useEffect(() => onMessage((m) => { if (m.to === 'admin' && m.type === 'apply') apply(m) }), [])
  async function remind() {
    const b = { date: demo.demo.date, slot: demo.demo.slot, place: demo.demo.place }
    const r = await send('user', { type: 'reminder', title: '[To Market Together] 장보기 안내', body: reminderText(b), url: '/?view=ticket' })
    setSent(r && r.ok ? '보냈어요 ✓' : `같은 브라우저 탭으로만 전달됨 (${(r && (r.reason || r.error)) || '푸시 미설정'})`)
  }
  return (
    <div className="admin">
      <header className="atop">
        <b>To Market Together · 같이 장보러 가요 · 담당자</b>
        <nav>
          {[['dispatch', '🗺️ 배차'], ['sim', '🚐 운행 시뮬레이션'], ['demand', '📊 수요 지도']].map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
        <div className="tools">
          <button className="btn small" onClick={() => apply(null)} title="푸시가 안 올 때">시연 신청 반영</button>
          <button className="btn small primary" onClick={remind}>🔔 전날 알림 보내기</button>
          <button className="btn small" onClick={() => { store.del('admin.applied'); setApplied(false); setBanner(null) }}>초기화</button>
          <button className="link" onClick={onLogout}>계정</button>
        </div>
      </header>
      {banner && <div className="banner" onClick={() => setBanner(null)}>🆕 새 장보기 신청 · {banner} <small>(닫기)</small></div>}
      {sent && <div className="banner info" onClick={() => setSent(null)}>전날 알림: {sent}</div>}
      {tab === 'dispatch' && <Dispatch applied={applied} />}
      {tab === 'sim' && <Simulation applied={applied} />}
      {tab === 'demand' && <Demand />}
    </div>
  )
}
