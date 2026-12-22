import { useEffect, useMemo, useState } from 'react'
import {
  demo, LIVE, SLOTS, KINDS, selectableDays, dayLabel, dayLong, parseYmd, placeById, residentById, myRide, isDemoCombo,
  reminderText, reminderIds, store, speak, say, enableVoice, hasKoreanVoice, send, onMessage, hm, THANKS, isThanks, takePendingThanks,
} from '../lib/core'
import credits from '../data/credits.json'
import { useMap, emojiIcon } from '../lib/MapView'

const PHONE = '051-000-0000' // 시연용 담당 기관 번호(가상)
const WD = ['일', '월', '화', '수', '목', '금', '토']
const KO_NUM = ['내일', '모레', '사흘 뒤', '나흘 뒤', '닷새 뒤', '엿새 뒤', '이레 뒤'] // selectableDays()와 같은 순서(내일부터)

// 날짜 목록에 보이는 '그날 신청한 이웃 수'. 시연 날짜는 실제 시연 자료(17명), 다른 날은 요일마다 1~6 사이에서 무작위로 뽑아 둔 가상 숫자
const NB_BY_WD = [1, 2, 1, 6, 1, 3, 4] // 일~토
const neighborsOn = (d) => (d === demo.demo.date ? 17 : NB_BY_WD[parseYmd(d).getDay()])

// 장소별 사진 (위키미디어 공용, 출처 표기). 그곳 사진이 공용에 없으면 비슷한 곳 사진을 쓰고 note로 밝힌다
// pos: 사진을 납작한 카드에 넣을 때 보여 줄 부분 (object-position)
const PHOTO = {
  sujeong: { img: 'market_haeundae', note: '다른 시장 사진' }, // 수정시장 공용 사진은 구청 행사 사진뿐
  choryang: { img: 'choryang', pos: '50% 80%' }, // 아케이드 안쪽이 보이게
  busanjin: { img: 'busanjin', pos: '50% 10%' }, // 위쪽 간판이 보이게
  pyeonghwa: { img: 'market_street', note: '다른 시장 사진' },
  jayu: { img: 'market_bupyeong', note: '다른 시장 사진' },
  emart: { img: 'mart_emart_sangmu', note: '다른 지점 사진' },
  lotte: { img: 'mart_lotte', note: '롯데몰 광복점 건물' },
  homeplus: { img: 'mart_hp_express', note: '다른 지점 사진' },
  topmart: { img: 'mart_topmart', note: '다른 지점 사진', pos: '50% 10%' }, // 위쪽 간판이 보이게
}
const KIND_PHOTO = { market: 'choryang2', mart: 'mart_emart' }
const Credit = ({ k, note }) => credits[k] ? <a className="credit" href={credits[k].page} target="_blank" rel="noreferrer">사진 {credits[k].artist} · {credits[k].license}{note ? ` · ${note}` : ''}</a> : null

function BoardMap({ uid }) {
  const r = residentById(uid)
  const [ref, map] = useMap(r.home, 18)
  useEffect(() => {
    if (!map) return
    const g = map.group()
    g.marker(r.home, emojiIcon('🏠', { size: 42, bg: '#fff7e6', border: '#c4551e' }), { label: { text: '우리 집', dir: 'top', offset: [0, -20], cls: 'tip' } })
    g.marker(r.board, emojiIcon('🚐', { size: 42, bg: '#eef6ee', border: '#4f7a55' }), { label: { text: '차가 서는 곳', dir: 'bottom', offset: [0, 20], cls: 'tip' } })
    g.polyline([r.home, r.board], { color: '#c4551e', weight: 5, dash: 'dot' })
    map.fit([r.home, r.board], { pad: 0.9, maxZoom: 18 })
    return () => g.remove()
  }, [map, uid])
  return <div ref={ref} className="ticket-map" />
}

function Ticket({ booking, fresh }) {
  const r = residentById(LIVE); const p = placeById(booking.place)
  const ride = isDemoCombo(booking) ? myRide(LIVE) : null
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
      </div>
    </div>
  )
}

export default function UserApp({ onLogout }) {
  const days = useMemo(selectableDays, [])
  const [step, setStep] = useState(() => {
    const view = new URLSearchParams(location.search).get('view')
    if (view === 'thanks') return 'thanks' // 감사 알림을 눌러 새로 열렸을 때
    return view === 'ticket' && store.get('booking') ? 'ticket' : 'start'
  })
  const [booking, setBooking] = useState(() => store.get('booking'))
  const [di, setDi] = useState(() => Math.max(0, days.indexOf(demo.demo.date)))
  const [kind, setKind] = useState('market')
  const [pi, setPi] = useState(0)
  const [slot, setSlot] = useState(demo.demo.slot)
  const [notice, setNotice] = useState(null) // { type: 'reminder' | 'thanks', text }
  const [hist, setHist] = useState([])
  const places = demo.places.filter((p) => p.kind === kind)
  const me = residentById(LIVE)
  const first = me.name.slice(1) // "순자"
  const placeAsk = kind === 'market' ? '어느 시장으로 가실까요?' : '어느 마트로 가실까요?'
  const placeSay = [places.map((p) => 'p_' + p.id), `${placeAsk} ${places.map((p) => p.name).join(', ')}`] // 고를 곳 이름을 차례로 읽어 줌

  const goto = (s) => { setHist((h) => [...h, step]); setStep(s) }
  const back = () => setHist((h) => { const p = h[h.length - 1]; if (p) setStep(p); return h.slice(0, -1) })
  const home = () => { setHist([]); setStep('home') }
  const openThanks = () => { setNotice(null); setHist([]); setStep('thanks') }
  // 운행이 끝나 감사 알림이 오면 내 예약을 지워 신청 전 상태로 (저장: localStorage 'hs4.booking' + booking 상태). 예약이 없어도 그대로 지나감
  const clearBooking = () => {
    try { store.del('booking') } catch { /* 저장소를 못 써도 화면은 비움 */ }
    setBooking(null)
    setStep((s) => (s === 'ticket' || s === 'done' ? 'home' : s)) // 표를 보고 있었다면 빈 화면이 되지 않게 첫 화면으로
  }
  useEffect(() => { // 앱이 닫혀 있다가 알림을 눌러 /?view=thanks 로 열린 경우
    const q = new URLSearchParams(location.search)
    if (q.get('view') !== 'thanks') return
    clearBooking()
    // 주소에서 view=thanks 를 떼어, 나중에 새로 신청한 뒤 새로 고침해도 그 예약이 또 지워지지 않게
    q.delete('view'); const rest = q.toString()
    try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '')) } catch { /* 무시 */ }
  }, [])
  // 폰이 잠겨 있거나 앱이 뒤에 있어 메시지를 못 받은 경우: 화면이 다시 보일 때 서비스 워커가 남긴 표시를 읽어 처리
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      takePendingThanks().then((f) => {
        if (!f) return
        clearBooking()
        if (f.opened) openThanks(); else setNotice({ type: 'thanks', text: THANKS.body })
      })
    }
    check()
    document.addEventListener('visibilitychange', check); window.addEventListener('focus', check); window.addEventListener('pageshow', check)
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); window.removeEventListener('pageshow', check) }
  }, [])
  const closeThanks = () => { setNotice((n) => (n && n.type === 'thanks' ? null : n)); home() } // 편지를 보는 동안 또 온 감사 배너는 같이 닫음
  const thanksText = `${first} 어르신, 오늘도 이용해 주셔서 감사합니다. 다음에도 이웃분들과 함께 모시러 가겠습니다. 늘 건강하세요. 동행자 드림.`

  useEffect(() => onMessage((m) => {
    if (m.to !== 'user' && !m.opened) return
    if (isThanks(m)) { // 감사 알림: 예약을 지우고, 알림을 눌러 들어왔으면 바로 편지, 화면을 보고 있었으면 배너(누르면 편지)
      clearBooking()
      takePendingThanks() // 여기서 처리했으니 서비스 워커가 남긴 표시는 지움 (나중에 편지가 또 열리지 않게)
      if (m.opened) openThanks(); else setNotice({ type: 'thanks', text: m.body || THANKS.body })
      return
    }
    if (m.type === 'reminder' || m.opened) {
      const b = store.get('booking'); if (!b) return
      setNotice({ type: 'reminder', text: m.body || reminderText(b) }); setStep('ticket'); say(reminderIds(b), m.body || reminderText(b))
    }
  }), [])
  useEffect(() => {
    if (step === 'home') say(['home'], `${first} 어르신, 무엇을 도와드릴까요? 장보기를 누르세요.`)
    if (step === 'date') say(['d_' + days[di]], `언제 가실까요? ${dayLong(days[di])}, ${KO_NUM[di]}`)
    if (step === 'kind') say(['k_market', 'k_mart'], '어디로 가실까요? 전통시장인가요, 마트인가요?')
    if (step === 'place') say(...placeSay)
    if (step === 'slot') say(['slotQ'], '오전에 가실까요, 오후에 가실까요?')
    if (step === 'thanks') say(['thanks'], thanksText) // TaemongTS 녹음(public/voice/thanks.mp3), 소리를 켠 뒤에만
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
    if (step === 'place') return placeSay
    if (step === 'kind') return [['k_market', 'k_mart'], '어디로 가실까요? 전통시장인가요, 마트인가요?']
    if (step === 'slot') return [['slotQ'], '오전에 가실까요, 오후에 가실까요?']
    if (step === 'confirm') return [['dc_' + draft.date, `c_${draft.slot}_${draft.place}`], `${dayLong(draft.date)} ${SLOTS[draft.slot].label}, ${placeById(draft.place).name} 가시는 거 맞지요?`]
    if ((step === 'done' || step === 'ticket') && booking) return [reminderIds(booking), reminderText(booking)]
    if (step === 'thanks') return [['thanks'], thanksText]
    return [['home'], `${first} 어르신, 무엇을 도와드릴까요?`]
  }
  const rail = (
    <div className="rail">
      <button onClick={() => say(...railSay())} aria-label="다시 듣기"><span>🔊</span>다시 듣기</button>
      <a href={`tel:${PHONE}`} aria-label="전화"><span>📞</span>전화</a>
    </div>
  )

  return (
    <div className="phone">
      {(si >= 0 || step === 'home') && ( // 첫 화면은 아직 시작 전이라 4칸 모두 빈 막대만
        <div className="topbar">
          {si >= 0 && <button className="chip-back" onClick={back}>‹ 앞으로</button>}
          <div className="progress">{STEPS.slice(0, 4).map((s, i) => <i key={s} className={i <= Math.min(si, 3) ? 'on' : ''} />)}</div>
        </div>
      )}
      {notice && notice.type === 'thanks' && step !== 'thanks' && <button className="toast" onClick={openThanks}><b>💌 감사 편지가 왔어요</b>{notice.text}</button>}
      {notice && notice.type !== 'thanks' && <div className="toast" onClick={() => setNotice(null)}><b>🔔 장보기 안내</b>{notice.text}<small>눌러서 닫기</small></div>}

      {step === 'start' && (
        <section className="cover">
          <img src="/img/hillside.jpg" alt="부산 산동네 언덕의 알록달록한 집들" />
          <div className="shade strong" />
          <Credit k="hillside" />
          <div className="cover-text">
            <p className="kicker">동구 산복도로 · To Market Together · 같이 장보러 가요</p>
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
          <div className="tile-wrap">
            <button className="tile-photo" onClick={() => goto('date')}>
              <img src="/img/market_gukje.jpg" alt="" /><div className="shade" />
              <div className="tile-cap"><b>장보기</b><small>이웃이랑 같이 시장 가기</small></div>
            </button>
            <Credit k="gukje" />
          </div>
          {booking ? (
            <button className="my-booking" onClick={() => { goto('ticket'); say(reminderIds(booking), reminderText(booking)) }}>
              <span className="mb-main">
                <small>내 예약</small>
                <b>{dayLong(booking.date)} {SLOTS[booking.slot].label}</b>
                <span>{placeById(booking.place).name}</span>
              </span>
              <span className="mb-stub">보기 ›</span>
            </button>
          ) : (
            <div className="my-booking empty">
              <span className="mb-main"><small>내 예약</small><b>아직 신청한 장보기가 없어요</b></span>
            </div>
          )}
        </section>
      )}

      {step === 'date' && ( // 한 줄에 하루씩 7일: 밀지 않고 눌러서 고른 뒤 확인
        <section className="dates">
          <p className="kicker dark">언제 가실까요?</p>
          <h2 className="ask">날짜를 눌러 주세요</h2>
          <div className="day-list">
            {days.map((d, i) => {
              const t = parseYmd(d), w = t.getDay()
              return (
                <button key={d} className={`day wd${w}${i === di ? ' on' : ''}`} aria-pressed={i === di}
                  onClick={() => { setDi(i); say(['d_' + d], `${dayLong(d)}, ${KO_NUM[i]}`) }}>
                  <span className="day-num"><small>{t.getMonth() + 1}월</small><b>{t.getDate()}</b></span>
                  <span className="day-wd">{WD[w]}요일</span>
                  <span className="day-nb">🚐 이웃 {neighborsOn(d)}</span>
                  <span className="day-rel">{KO_NUM[i]}</span>
                </button>
              )
            })}
          </div>
          <button className="pill" onClick={() => goto('kind')}>{dayLong(days[di])}로 할게요</button>
        </section>
      )}

      {step === 'kind' && (
        <section className="kinds">
          <p className="kicker dark">어디로 가실까요?</p>
          {['market', 'mart'].map((k) => (
            <div className="kind-card" key={k}>
              <button className="tile-photo" onClick={() => { setKind(k); goto('place') }}>
                <img src={`/img/${KIND_PHOTO[k]}.jpg`} alt="" /><div className="shade" />
                <div className="tile-cap">
                  <b>{KINDS[k]}</b>
                  <small>{k === 'market' ? '사람 구경, 단골 가게 · ' : '큰 마트 · '}{demo.places.filter((p) => p.kind === k).length}곳</small>
                  <span className="go">{KINDS[k]} 갈래요 ›</span>
                </div>
              </button>
              <Credit k={KIND_PHOTO[k]} note={k === 'mart' ? '예시 사진' : '초량시장'} />
            </div>
          ))}
        </section>
      )}

      {step === 'place' && ( // 전통시장·마트 카드와 같은 모양, 높이는 2/3. 많으면 아래로 넘겨 봄
        <section className="places">
          <p className="kicker dark">{placeAsk}</p>
          {places.map((p, i) => {
            const ph = PHOTO[p.id] || {}
            return (
              <div className="place-card" key={p.id}>
                <button className="tile-photo" onClick={() => { setPi(i); goto('slot') }}>
                  {ph.img && <img src={`/img/${ph.img}.jpg`} alt="" style={{ objectPosition: ph.pos }} />}<div className="shade" />
                  <div className="tile-cap">
                    <b>{p.name}</b>
                    <small>{p.addr}</small>
                    {p.id === demo.demo.place && <small className="pick">동네 분들이 제일 많이 가요</small>}
                    <span className="go">여기로 갈래요 ›</span>
                  </div>
                </button>
                {ph.img && <Credit k={ph.img} note={ph.note} />}
              </div>
            )
          })}
        </section>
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

      {step === 'thanks' && ( // 운행이 끝나고 온 감사 편지 (감사 알림을 누르면 열림)
        <section className="thanks">
          <p className="kicker dark">동행자가 보낸 편지</p>
          <div className="letter">
            <p>{first} 어르신,</p>
            <p>오늘도<br /><b>이용해 주셔서<br />감사합니다.</b></p>
            <p>다음에도 이웃분들과 함께<br />모시러 가겠습니다.<br />늘 건강하세요.</p>
            <p className="sign">— 동행자 드림</p>
          </div>
          <button className="pill big" onClick={closeThanks}>편지 닫기</button>
        </section>
      )}

      {step !== 'start' && rail}
    </div>
  )
}

function SpeakOnce({ ids, text }) { useEffect(() => { say(ids, text) }, [text]); return null }
