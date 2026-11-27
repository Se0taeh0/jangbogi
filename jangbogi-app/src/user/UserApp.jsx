import { useEffect, useMemo, useRef, useState } from 'react'
import {
  demo, LIVE, SLOTS, KINDS, selectableDays, dayLabel, dayLong, placeById, residentById, myRide, isDemoCombo,
  reminderText, store, speak, enableVoice, hasKoreanVoice, send, onMessage, hm,
} from '../lib/core'
import { useLeaflet, emojiIcon, L } from '../lib/MapView'

const PHONE = '051-000-0000' // 시연용 담당 기관 번호(가상)

function Swiper({ items, index, setIndex, render, sayOf }) {
  const start = useRef(null)
  const go = (d) => setIndex((i) => Math.min(items.length - 1, Math.max(0, i + d)))
  useEffect(() => { speak(sayOf(items[index])) }, [index])
  return (
    <div className="swiper"
      onTouchStart={(e) => { start.current = e.touches[0].clientY }}
      onTouchEnd={(e) => { if (start.current == null) return; const dy = e.changedTouches[0].clientY - start.current; if (Math.abs(dy) > 40) go(dy < 0 ? 1 : -1); start.current = null }}
      onWheel={(e) => { if (Math.abs(e.deltaY) > 30) go(e.deltaY > 0 ? 1 : -1) }}>
      <button className="nav up" disabled={index === 0} onClick={() => go(-1)} aria-label="이전">▲</button>
      <div className="card big" key={index}>{render(items[index])}</div>
      <button className="nav down" disabled={index === items.length - 1} onClick={() => go(1)} aria-label="다음">▼</button>
      <div className="dots">{index + 1} / {items.length} · 위아래로 넘겨 보세요</div>
    </div>
  )
}

function BoardMap({ uid }) {
  const r = residentById(uid)
  const [ref, mapRef] = useLeaflet(r.home, 18)
  useEffect(() => {
    const m = mapRef.current; if (!m) return
    const g = L.layerGroup().addTo(m)
    L.marker(r.home, { icon: emojiIcon('🏠', { size: 40, bg: '#fff3bf', border: '#e67700' }) }).addTo(g).bindTooltip('우리 집', { permanent: true, direction: 'top', offset: [0, -18] })
    L.marker(r.board, { icon: emojiIcon('🚐', { size: 40, bg: '#d3f9d8', border: '#2b8a3e' }) }).addTo(g).bindTooltip('차가 서는 곳', { permanent: true, direction: 'bottom', offset: [0, 18] })
    L.polyline([r.home, r.board], { color: '#2b8a3e', weight: 5, dashArray: '8 8' }).addTo(g)
    m.fitBounds(L.latLngBounds([r.home, r.board]).pad(0.8), { maxZoom: 18 })
    return () => g.remove()
  }, [uid])
  return <div ref={ref} className="map small" />
}

function RideInfo({ booking }) {
  const r = residentById(LIVE); const p = placeById(booking.place)
  const ride = isDemoCombo(booking) ? myRide(LIVE) : null
  return (
    <div className="ride">
      <BoardMap uid={LIVE} />
      <ul className="facts">
        <li>📅 <b>{dayLong(booking.date)} {SLOTS[booking.slot].label}</b> · {p.name}</li>
        <li>🚶 차가 서는 곳까지 <b>{r.walkM}m</b> (걸어서 약 {r.walkMin}분) · {r.boardRoad}</li>
        <li>🙋 <b>집에서 기다리세요.</b> 동행자가 집 앞까지 모시러 갑니다.</li>
        {ride ? <li>⏰ <b>{hm(ride.pickup.carArrive)}쯤</b> 모시러 가요 · <span className="chip" style={{ background: ride.color }}>{ride.car}호차</span></li>
          : <li>⏳ 배차 대기 중이에요. 정해지면 알려 드릴게요.</li>}
      </ul>
    </div>
  )
}

export default function UserApp({ onLogout }) {
  const days = useMemo(selectableDays, [])
  const [step, setStep] = useState(() => (new URLSearchParams(location.search).get('view') === 'ticket' && store.get('booking') ? 'ticket' : 'start'))
  const [booking, setBooking] = useState(() => store.get('booking'))
  const [di, setDi] = useState(() => Math.max(0, days.indexOf(demo.demo.date)))
  const [kind, setKind] = useState(null)
  const [pi, setPi] = useState(0)
  const [slot, setSlot] = useState(demo.demo.slot)
  const [notice, setNotice] = useState(null)
  const [hist, setHist] = useState([])
  const places = demo.places.filter((p) => p.kind === kind)
  const me = residentById(LIVE)

  const goto = (s) => { setHist((h) => [...h, step]); setStep(s) }
  const back = () => setHist((h) => { const p = h[h.length - 1]; if (p) setStep(p); return h.slice(0, -1) })

  useEffect(() => onMessage((m) => {
    if (m.to !== 'user' && !m.opened) return
    if (m.type === 'reminder' || m.opened) {
      const b = store.get('booking'); if (!b) return
      setNotice(m.body || reminderText(b)); setStep('ticket'); speak(m.body || reminderText(b))
    }
  }), [])

  useEffect(() => {
    if (step === 'home') speak('무엇을 도와드릴까요? 장보기를 누르세요.')
    if (step === 'kind') speak('어디로 가실까요? 전통시장인가요, 마트인가요?')
    if (step === 'slot') speak('오전에 가실까요, 오후에 가실까요?')
  }, [step])

  const draft = { date: days[di], place: places[pi] && places[pi].id, slot }
  const neighbors = isDemoCombo(booking) ? demo.after.reduce((s, c) => s + c.order.length, 0) - 1 : 0

  async function confirm() {
    const b = { ...draft, uid: LIVE, at: Date.now() }
    store.set('booking', b); setBooking(b); goto('done')
    const p = placeById(b.place)
    speak(`신청했어요. ${dayLong(b.date)} ${SLOTS[b.slot].label}, ${p.name}. 집에서 기다리시면 동행자가 모시러 갑니다.`)
    await send('admin', { type: 'apply', title: '새 장보기 신청', body: `${me.name} 어르신 · ${dayLabel(b.date)} ${SLOTS[b.slot].label} ${p.name}`, booking: b, uid: LIVE })
  }

  return (
    <div className="user">
      <header className="top">
        {hist.length > 0 && step !== 'done' ? <button className="back" onClick={back}>← 앞으로</button> : <span />}
        <b>같이 장보러 가요</b>
        <a className="call" href={`tel:${PHONE}`}>📞 전화</a>
      </header>

      {notice && (
        <div className="notice" onClick={() => setNotice(null)}>🔔 {notice}<small>눌러서 닫기</small></div>
      )}

      {step === 'start' && (
        <main className="center">
          <div className="hero">🛒👵🚐</div>
          <h1>같이 장보러 가요</h1>
          <p className="lead">{me.name} 어르신, 안녕하세요</p>
          <button className="btn primary huge" onClick={() => { enableVoice(); goto('home') }}>시작하기</button>
          <p className="muted">누르면 소리로 안내해 드려요{!hasKoreanVoice() ? ' (이 폰에 한국어 음성이 없으면 글로만 보여요)' : ''}</p>
          <button className="link" onClick={onLogout}>계정 바꾸기</button>
        </main>
      )}

      {step === 'home' && (
        <main className="stack">
          <button className="btn tile shop" onClick={() => goto('date')}>🛒<span>장보기</span><small>이웃과 같이 시장 가기</small></button>
          <button className="btn tile sos" disabled>🚨<span>위급상황 신고</span><small>준비 중</small></button>
          <button className="btn tile etc" disabled>➕<span>준비 중</span><small>세 번째 기능</small></button>
          {booking && <button className="btn" onClick={() => goto('ticket')}>📋 내 신청 보기</button>}
        </main>
      )}

      {step === 'date' && (
        <main>
          <h2 className="q">언제 가실까요?</h2>
          <Swiper items={days} index={di} setIndex={setDi} sayOf={(d) => dayLong(d)}
            render={(d) => <><div className="emoji">📅</div><div className="title">{dayLabel(d)}</div><div className="sub">{d === days[0] ? '오늘' : `${days.indexOf(d)}일 뒤`}</div></>} />
          <button className="btn primary huge" onClick={() => goto('kind')}>이 날로</button>
        </main>
      )}

      {step === 'kind' && (
        <main className="stack">
          <h2 className="q">어디로 가실까요?</h2>
          {Object.entries(KINDS).map(([k, label]) => (
            <button key={k} className="btn tile" onClick={() => { setKind(k); const list = demo.places.filter((p) => p.kind === k); setPi(Math.max(0, list.findIndex((p) => p.id === demo.demo.place))); goto('place') }}>
              {k === 'market' ? '🏮' : '🏬'}<span>{label}</span><small>{demo.places.filter((p) => p.kind === k).length}곳</small>
            </button>
          ))}
        </main>
      )}

      {step === 'place' && places.length > 0 && (
        <main>
          <h2 className="q">{KINDS[kind]} 고르기</h2>
          <Swiper items={places} index={Math.min(pi, places.length - 1)} setIndex={setPi} sayOf={(p) => p.name}
            render={(p) => <><div className="emoji">{p.kind === 'market' ? '🏮' : '🏬'}</div><div className="title">{p.name}</div><div className="sub">{p.addr}</div></>} />
          <button className="btn primary huge" onClick={() => goto('slot')}>이걸로</button>
        </main>
      )}

      {step === 'slot' && (
        <main className="stack">
          <h2 className="q">몇 시에 가실까요?</h2>
          {Object.entries(SLOTS).map(([k, s]) => (
            <button key={k} className={`btn tile ${slot === k ? 'sel' : ''}`} onClick={() => { setSlot(k); goto('confirm') }}>
              {k === 'am' ? '🌅' : '🌇'}<span>{s.label}</span><small>{s.range}</small>
            </button>
          ))}
        </main>
      )}

      {step === 'confirm' && (
        <main className="center">
          <h2 className="q">이렇게 신청할까요?</h2>
          <div className="card big confirm">
            <div className="title">{dayLong(draft.date)}</div>
            <div className="title">{SLOTS[draft.slot].label} ({SLOTS[draft.slot].range})</div>
            <div className="title">{placeById(draft.place).name}</div>
          </div>
          <SpeakOnce text={`${dayLong(draft.date)} ${SLOTS[draft.slot].label}, ${placeById(draft.place).name} 가시는 거 맞지요?`} />
          <button className="btn primary huge" onClick={confirm}>네, 신청할게요</button>
          <button className="btn" onClick={back}>아니요, 다시 고를게요</button>
        </main>
      )}

      {(step === 'done' || step === 'ticket') && booking && (
        <main>
          {step === 'done' && <div className="ok">✅ 신청했어요!<br /><small>{neighbors > 0
            ? <>같은 차 이웃 <b>{(myRide(LIVE)?.size || 1) - 1}명</b> · 같은 시간 {placeById(booking.place).name} <b>{neighbors}명</b></>
            : <>아직 같은 시간 신청한 이웃이 없어요 (배차 대기)</>}</small></div>}
          {step === 'ticket' && <h2 className="q">내 신청</h2>}
          <h3 className="sub2">여기서 타세요</h3>
          <RideInfo booking={booking} />
          <div className="row">
            <button className="btn" onClick={() => speak(reminderText(booking))}>🔊 다시 듣기</button>
            <button className="btn" onClick={() => { setHist([]); setStep('home') }}>처음으로</button>
          </div>
        </main>
      )}
    </div>
  )
}

function SpeakOnce({ text }) { useEffect(() => { speak(text) }, [text]); return null }
