import { useEffect, useMemo, useRef, useState } from 'react'
import {
  demo, LIVE, SLOTS, KINDS, selectableDays, dayLabel, dayLong, parseYmd, placeById, residentById, myRide, isDemoCombo,
  reminderText, reminderIds, store, speak, say, enableVoice, hasKoreanVoice, send, onMessage, hm,
} from '../lib/core'
import credits from '../data/credits.json'
import { useLeaflet, emojiIcon, L } from '../lib/MapView'

const PHONE = '051-000-0000' // 시연용 담당 기관 번호(가상)
const WD = ['일', '월', '화', '수', '목', '금', '토']
const KO_NUM = ['오늘', '내일', '모레', '사흘 뒤', '나흘 뒤', '닷새 뒤', '엿새 뒤', '이레 뒤']

// 장소별 사진 (위키미디어 공용, 출처 표기). 사진 없는 곳은 따뜻한 그림 카드
const PHOTO = { busanjin: 'busanjin', choryang: 'choryang', emart: 'mart_emart', homeplus: 'mart_homeplus' }
const OTHER_BRANCH = { emart: true, homeplus: true } // 같은 브랜드 다른 지점 사진
const KIND_PHOTO = { market: 'choryang2', mart: 'mart_emart' }
const Credit = ({ k, note }) => credits[k] ? <a className="credit" href={credits[k].page} target="_blank" rel="noreferrer">사진 {credits[k].artist} · {credits[k].license}{note ? ` · ${note}` : ''}</a> : null

// ---- 틱톡처럼 위아래로 넘기는 전체 화면 피드
function Feed({ items, start = 0, onIndex, renderBg, renderCaption, voice }) {
  const ref = useRef(null)
  const [cur, setCur] = useState(start)
  useEffect(() => { // 처음 위치로 이동
    const el = ref.current; if (!el) return
    el.scrollTo({ top: start * el.clientHeight, behavior: 'instant' })
  }, [])
  useEffect(() => {
    const el = ref.current; if (!el) return
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && e.intersectionRatio > 0.6) setCur(Number(e.target.dataset.i)) }), { root: el, threshold: [0.6] })
    el.querySelectorAll('.slide').forEach((s) => io.observe(s))
    return () => io.disconnect()
  }, [items])
  useEffect(() => { onIndex && onIndex(cur); if (voice) { const [ids, text] = voice(items[cur]); say(ids, text) } }, [cur])
  return (
    <div className="feed" ref={ref}>
      {items.map((it, i) => (
        <section className="slide" data-i={i} key={i}>
          {renderBg(it, i)}
          <div className="shade" />
          <div className="caption">{renderCaption(it, i)}</div>
        </section>
      ))}
      {cur < items.length - 1 && <div className="hint">위로 밀면 다음 ▲</div>}
    </div>
  )
}

function BoardMap({ uid }) {
  const r = residentById(uid)
  const [ref, mapRef] = useLeaflet(r.home, 18)
  useEffect(() => {
    const m = mapRef.current; if (!m) return
    const g = L.layerGroup().addTo(m)
    L.marker(r.home, { icon: emojiIcon('🏠', { size: 42, bg: '#fff7e6', border: '#c4551e' }) }).addTo(g).bindTooltip('우리 집', { permanent: true, direction: 'top', offset: [0, -20], className: 'tip' })
    L.marker(r.board, { icon: emojiIcon('🚐', { size: 42, bg: '#eef6ee', border: '#4f7a55' }) }).addTo(g).bindTooltip('차가 서는 곳', { permanent: true, direction: 'bottom', offset: [0, 20], className: 'tip' })
    L.polyline([r.home, r.board], { color: '#c4551e', weight: 5, dashArray: '2 10', lineCap: 'round' }).addTo(g)
    m.fitBounds(L.latLngBounds([r.home, r.board]).pad(0.9), { maxZoom: 18 })
    return () => g.remove()
  }, [uid])
  return <div ref={ref} className="ticket-map" />
}

function Ticket({ booking, fresh }) {
  const r = residentById(LIVE); const p = placeById(booking.place)
  const ride = isDemoCombo(booking) ? myRide(LIVE) : null
  const total = isDemoCombo(booking) ? demo.after.reduce((s, c) => s + c.order.length, 0) : 1
  return (
    <div className="ticket">
      {fresh && <div className="stamp">신청 완료</div>}
      <BoardMap uid={LIVE} />
      <div className="ticket-body">
        <div className="t-date">{dayLong(booking.date)} <b>{SLOTS[booking.slot].label}</b></div>
        <div className="t-place">{p.name}</div>
        <div className="perf" />
        {ride ? (
          <div className="t-grid">
            <div><small>모시러 가는 시간</small><b>{hm(ride.pickup.carArrive)}쯤</b></div>
            <div><small>타실 차</small><b style={{ color: ride.color }}>{ride.car}호차</b></div>
            <div><small>차가 서는 곳</small><b>{r.boardRoad}</b></div>
            <div><small>같은 차 이웃</small><b>{ride.size - 1}분</b></div>
          </div>
        ) : <p className="t-wait">아직 같은 시간 신청한 이웃이 없어요.<br />차가 정해지면 바로 알려 드릴게요.</p>}
        <p className="t-warm">🙋 <b>댁에서 편히 기다리세요.</b><br />동행자가 집 앞까지 모시러 갑니다. 차까지 {r.walkM}m, 천천히 걸어 {r.walkMin}분이에요.</p>
        {ride && <p className="t-small">같은 시간 {p.name} 가시는 분 {total}명 · 돌아올 땐 집 앞까지 모셔다 드려요</p>}
      </div>
    </div>
  )
}

export default function UserApp({ onLogout }) {
  const days = useMemo(selectableDays, [])
  const [step, setStep] = useState(() => (new URLSearchParams(location.search).get('view') === 'ticket' && store.get('booking') ? 'ticket' : 'start'))
  const [booking, setBooking] = useState(() => store.get('booking'))
  const [di, setDi] = useState(() => Math.max(0, days.indexOf(demo.demo.date)))
  const [kind, setKind] = useState('market')
  const [pi, setPi] = useState(0)
  const [slot, setSlot] = useState(demo.demo.slot)
  const [notice, setNotice] = useState(null)
  const [hist, setHist] = useState([])
  const places = demo.places.filter((p) => p.kind === kind)
  const me = residentById(LIVE)
  const first = me.name.slice(1) // "순자"

  const goto = (s) => { setHist((h) => [...h, step]); setStep(s) }
  const back = () => setHist((h) => { const p = h[h.length - 1]; if (p) setStep(p); return h.slice(0, -1) })
  const home = () => { setHist([]); setStep('home') }

  useEffect(() => onMessage((m) => {
    if (m.to !== 'user' && !m.opened) return
    if (m.type === 'reminder' || m.opened) {
      const b = store.get('booking'); if (!b) return
      setNotice(m.body || reminderText(b)); setStep('ticket'); say(reminderIds(b), m.body || reminderText(b))
    }
  }), [])
  useEffect(() => {
    if (step === 'home') say(['home'], `${first} 어르신, 무엇을 도와드릴까요? 장보기를 누르세요.`)
    if (step === 'slot') say(['slotQ'], '오전에 가실까요, 오후에 가실까요?')
  }, [step])

  const draft = { date: days[di], place: places[pi] && places[pi].id, slot }
  const STEPS = ['date', 'kind', 'place', 'slot', 'confirm']
  const si = STEPS.indexOf(step)

  async function confirm() {
    const b = { ...draft, uid: LIVE, at: Date.now() }
    store.set('booking', b); setBooking(b); setHist([]); setStep('done')
    const p = placeById(b.place)
    say(['done'], `신청했어요. ${dayLong(b.date)} ${SLOTS[b.slot].label}, ${p.name}. 댁에서 기다리시면 동행자가 모시러 갑니다.`)
    await send('admin', { type: 'apply', title: '새 장보기 신청', body: `${me.name} 어르신 · ${dayLabel(b.date)} ${SLOTS[b.slot].label} ${p.name}`, booking: b, uid: LIVE })
  }

  function railSay() { // [녹음 조각, 대신 읽을 글]
    if (step === 'date') return [['d_' + days[di]], dayLong(days[di])]
    if (step === 'place') return [[places[pi] && 'p_' + places[pi].id], places[pi] && places[pi].name]
    if (step === 'kind') return [['k_' + kind], '전통시장인가요, 마트인가요?']
    if (step === 'slot') return [['slotQ'], '오전에 가실까요, 오후에 가실까요?']
    if (step === 'confirm') return [['dc_' + draft.date, `c_${draft.slot}_${draft.place}`], `${dayLong(draft.date)} ${SLOTS[draft.slot].label}, ${placeById(draft.place).name} 가시는 거 맞지요?`]
    if ((step === 'done' || step === 'ticket') && booking) return [reminderIds(booking), reminderText(booking)]
    return [['home'], `${first} 어르신, 무엇을 도와드릴까요?`]
  }
  const rail = (
    <div className="rail">
      <button onClick={() => say(...railSay())} aria-label="다시 듣기"><span>🔊</span>다시 듣기</button>
      <a href={`tel:${PHONE}`} aria-label="전화"><span>📞</span>전화</a>
      {step !== 'home' && <button onClick={home} aria-label="처음"><span>🏡</span>처음</button>}
    </div>
  )

  return (
    <div className="phone">
      {si >= 0 && (
        <div className="topbar">
          <button className="chip-back" onClick={back}>‹ 앞으로</button>
          <div className="progress">{STEPS.slice(0, 4).map((s, i) => <i key={s} className={i <= Math.min(si, 3) ? 'on' : ''} />)}</div>
        </div>
      )}
      {notice && <div className="toast" onClick={() => setNotice(null)}><b>🔔 장보기 안내</b>{notice}<small>눌러서 닫기</small></div>}

      {step === 'start' && (
        <section className="cover">
          <img src="/img/stairs.jpg" alt="부산 동구 168계단" />
          <div className="shade strong" />
          <Credit k="stairs" />
          <div className="cover-text">
            <p className="kicker">동구 산복도로 · 같이 장보러 가요</p>
            <h1>{first} 어르신,<br />오늘도 반가워요</h1>
            <p>계단 걱정 없이, 이웃이랑 같이<br />시장 구경 가요.</p>
            <button className="pill big" onClick={() => { enableVoice(); goto('home') }}>시작하기</button>
            <p className="tiny-note">누르면 소리로 안내해 드려요</p>
            <button className="ghost" onClick={onLogout}>계정 바꾸기</button>
          </div>
        </section>
      )}

      {step === 'home' && (
        <section className="home">
          <p className="hello">{first} 어르신,<br /><b>무엇을 도와드릴까요?</b></p>
          <button className="tile-photo" onClick={() => goto('date')}>
            <img src="/img/choryang2.jpg" alt="" /><div className="shade" />
            <div className="tile-cap"><span className="big-emoji">🛒</span><b>장보기</b><small>이웃이랑 같이 시장 가기</small></div>
          </button>
          <div className="tile-row">
            <button className="tile-soft sos" disabled><span>🚨</span><b>위급할 때</b><small>준비 중</small></button>
            <button className="tile-soft" disabled><span>🌱</span><b>준비 중</b><small>세 번째 기능</small></button>
          </div>
          {booking && <button className="pill outline" onClick={() => goto('ticket')}>📋 내 장보기 표 보기</button>}
          <Credit k="choryang2" />
        </section>
      )}

      {step === 'date' && (
        <Feed items={days} start={di} onIndex={setDi} voice={(d) => [['d_' + d], `${dayLong(d)}, ${KO_NUM[days.indexOf(d)]}`]}
          renderBg={(d) => { const w = parseYmd(d).getDay(); return <div className={`paper wd${w}`}><div className="cal"><small>{parseYmd(d).getMonth() + 1}월</small><b>{parseYmd(d).getDate()}</b><span>{WD[w]}요일</span></div></div> }}
          renderCaption={(d, i) => (<>
            <p className="kicker">언제 가실까요?</p>
            <h2>{dayLabel(d)}</h2>
            <p className="sub">{KO_NUM[i]}{d === demo.demo.date ? ' · 이웃 17분이 이날 가세요' : ''}</p>
            <button className="pill" onClick={() => { setDi(i); goto('kind') }}>이 날로 할게요</button>
          </>)} />
      )}

      {step === 'kind' && (
        <Feed items={['market', 'mart']} start={kind === 'mart' ? 1 : 0} voice={(k) => [['k_' + k], `어디로 가실까요? ${KINDS[k]}`]}
          renderBg={(k) => <><img className="bg" src={`/img/${KIND_PHOTO[k]}.jpg`} alt="" /><Credit k={KIND_PHOTO[k]} note={k === 'mart' ? '예시 사진' : '초량시장'} /></>}
          renderCaption={(k) => (<>
            <p className="kicker">어디로 가실까요?</p>
            <h2>{KINDS[k]}</h2>
            <p className="sub">{k === 'market' ? '사람 구경, 단골 가게 · ' : '큰 마트 · '}{demo.places.filter((p) => p.kind === k).length}곳</p>
            <button className="pill" onClick={() => { setKind(k); const list = demo.places.filter((p) => p.kind === k); setPi(Math.max(0, list.findIndex((p) => p.id === demo.demo.place))); goto('place') }}>{KINDS[k]} 갈래요</button>
          </>)} />
      )}

      {step === 'place' && places.length > 0 && (
        <Feed key={kind} items={places} start={Math.min(pi, places.length - 1)} onIndex={setPi} voice={(p) => [['p_' + p.id], p.name]}
          renderBg={(p) => PHOTO[p.id]
            ? <><img className="bg" src={`/img/${PHOTO[p.id]}.jpg`} alt={p.name} /><Credit k={PHOTO[p.id]} note={OTHER_BRANCH[p.id] ? '다른 지점 사진' : ''} /></>
            : <div className={`paper ${p.kind}`}><div className="place-art">{p.kind === 'market' ? '🏮' : '🛍️'}<b>{p.name.replace('전통시장', '')}</b></div></div>}
          renderCaption={(p, i) => (<>
            <p className="kicker">{KINDS[kind]} 고르기</p>
            <h2>{p.name}</h2>
            <p className="sub">{p.addr}{p.id === demo.demo.place ? ' · 동네 분들이 제일 많이 가요' : ''}</p>
            <button className="pill" onClick={() => { setPi(i); goto('slot') }}>여기로 갈게요</button>
          </>)} />
      )}

      {step === 'slot' && (
        <section className="slots">
          <p className="kicker dark">몇 시에 가실까요?</p>
          {Object.entries(SLOTS).map(([k, s]) => (
            <button key={k} className={`slot ${k}`} onClick={() => { setSlot(k); goto('confirm') }}>
              <span>{k === 'am' ? '🌤️' : '🌇'}</span><b>{s.label}</b><small>{s.range}</small>
            </button>
          ))}
        </section>
      )}

      {step === 'confirm' && (
        <section className="confirm">
          <p className="kicker dark">이렇게 신청할까요?</p>
          <div className="letter">
            <p>{first} 어르신,</p>
            <p><b>{dayLong(draft.date)}</b><br /><b>{SLOTS[draft.slot].label}</b>({SLOTS[draft.slot].range})에<br /><b>{placeById(draft.place).name}</b> 가시는 거 맞지요?</p>
            <p className="sign">— 동행자 드림</p>
          </div>
          <SpeakOnce ids={['dc_' + draft.date, `c_${draft.slot}_${draft.place}`]} text={`${dayLong(draft.date)} ${SLOTS[draft.slot].label}, ${placeById(draft.place).name} 가시는 거 맞지요?`} />
          <button className="pill big" onClick={confirm}>네, 신청할게요</button>
          <button className="ghost dark" onClick={back}>아니요, 다시 고를게요</button>
        </section>
      )}

      {(step === 'done' || step === 'ticket') && booking && (
        <section className="done">
          <p className="kicker dark">{step === 'done' ? '신청했어요! 여기서 타세요' : '내 장보기 표'}</p>
          <Ticket booking={booking} fresh={step === 'done'} />
          <button className="pill outline" onClick={home}>처음으로</button>
        </section>
      )}

      {step !== 'start' && rail}
    </div>
  )
}

function SpeakOnce({ ids, text }) { useEffect(() => { say(ids, text) }, [text]); return null }
