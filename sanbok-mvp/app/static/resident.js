'use strict';
/* 주민 화면: 바로 가기 줄 + 지도 + 목록 + 자세히 보기(돌아가는 길, 멈췄어요 신고, 알림 받기) */

const POLL_MS = 5000;            // 5초마다 상태 확인
const ROUTE_TIMEOUT_MS = 4000;   // 보행 경로 서버 응답 대기
const ROUTE_RETRY_MS = 60000;    // 실패한 경로는 1분 뒤에만 다시 시도 (공용 서버에 부담 주지 않기)
const OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
const FAR_M = 1000;              // 이보다 멀면 '걸어가기에는 멉니다'
const BUSAN_CENTER = [35.115, 129.035];

const $ = (id) => document.getElementById(id);

let facilities = [];
let listSig = '';
let storySig = '';
let detailSig = '';
let openId = null;               // 자세히 보기로 연 시설
let confirming = false;          // '멈췄어요' 확인 단계
let reportBusy = false;
let reportMsg = null;            // { id, ok, until }
let userPos = null;              // { lat, lng }
const routes = new Map();        // 'A>B' → { state: 'pending'|'ok'|'fail', coords, minutes, meters, at }

// 알림 받기: 고른 시설 id 와 마지막으로 본 상태를 기기에 저장
const watch = new Set(store.get('sanbok.watch', []));
let lastSeen = store.get('sanbok.lastSeen', {});
if (!lastSeen || typeof lastSeen !== 'object') lastSeen = {};

const byId = (id) => facilities.find((f) => f.id === id) || null;

// ───────────── 지도 ─────────────
let map = null;
let fittedOnce = false;
let routeLine = null;
let lastFitKey = null;           // 마지막으로 지도를 맞춘 '시설|상태|대체 시설'
let meMarker = null;
const markers = new Map();       // id → { marker, key }

function initMap() {
  const box = $('map');
  if (!window.L) {               // CDN 을 못 불러와도 목록은 쓸 수 있게
    box.classList.add('map-fail');
    box.textContent = t('map.fail');
    return;
  }
  map = L.map(box).setView(BUSAN_CENTER, 13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
}

function pinIcon(key, selected) {
  const s = STATUS[key];
  // cls·mark 는 코드 안의 고정값이라 HTML 로 넣어도 안전하다.
  return L.divIcon({
    className: '',
    html: '<div class="pin ' + s.cls + (selected ? ' sel' : '') + '">' + s.mark + '</div>',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function updateMarkers() {
  if (!map) return;
  const alive = new Set();
  for (const f of facilities) {
    if (!hasCoord(f)) continue;
    alive.add(f.id);
    const eff = effStatus(f);
    const key = eff + (f.id === openId ? '|sel' : '');
    let m = markers.get(f.id);
    if (!m) {
      const marker = L.marker([f.lat, f.lng], {
        icon: pinIcon(eff, f.id === openId),
        title: facName(f) + ' — ' + STATUS[eff].label,
        alt: facName(f) + ' ' + STATUS[eff].label,
        keyboard: true,
      }).addTo(map);
      marker.on('click', () => openDetail(f.id));
      m = { marker, key };
      markers.set(f.id, m);
    } else if (m.key !== key) {
      m.marker.setIcon(pinIcon(eff, f.id === openId));
      m.key = key;
    }
    m.marker.setLatLng([f.lat, f.lng]);
    m.marker.setZIndexOffset(f.id === openId ? 1000 : (3 - STATUS[eff].rank) * 100);
  }
  for (const [id, m] of markers) {
    if (!alive.has(id)) { m.marker.remove(); markers.delete(id); }
  }
  if (!fittedOnce && alive.size && !openId) { fitAll(); fittedOnce = true; }
}

function fitAll() {
  if (!map) return;
  const pts = facilities.filter(hasCoord).map((f) => [f.lat, f.lng]);
  if (!pts.length) return;
  if (pts.length === 1) map.setView(pts[0], 16);
  else map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 16 });
}

// ───────────── 정렬·목록 ─────────────
function distFromMe(f) {
  if (!userPos || !hasCoord(f)) return null;
  return haversine(userPos.lat, userPos.lng, f.lat, f.lng);
}

function sortedFacilities() {
  // 멈춤 → 멈춤 의심 → 점검 → 운행 중, 그다음 (위치를 허락했으면) 가까운 순, 그다음 이름순
  return facilities.slice().sort((a, b) => {
    const ra = STATUS[effStatus(a)].rank, rb = STATUS[effStatus(b)].rank;
    if (ra !== rb) return ra - rb;
    const da = distFromMe(a), db = distFromMe(b);
    if (da != null && db != null && da !== db) return da - db;
    if (da != null && db == null) return -1;
    if (da == null && db != null) return 1;
    return a.name.localeCompare(b.name, 'ko');
  });
}

function renderSummary() {
  const n = { stopped: 0, suspected: 0, maintenance: 0, running: 0 };
  for (const f of facilities) n[effStatus(f)]++;
  const parts = [];
  if (n.stopped) parts.push(t('sum.stopped', { n: n.stopped }));
  if (n.suspected) parts.push(t('sum.suspected', { n: n.suspected }));
  if (n.maintenance) parts.push(t('sum.maintenance', { n: n.maintenance }));
  parts.push(t('sum.running', { n: n.running }));
  $('summary').textContent = facilities.length ? parts.join(' · ') : t('sum.none');
}

// 맨 위 바로 가기 줄: 시설마다 동그라미 하나(고리 색 = 상태). 멈춘 곳이 앞에 온다.
function renderStories(list) {
  const sig = JSON.stringify(list.map((f) => [f.id, effStatus(f)]));
  if (sig === storySig) return;
  storySig = sig;
  const box = $('stories');
  clear(box);
  for (const f of list) {
    const eff = effStatus(f);
    box.append(el('button', { type: 'button', class: 'story', 'data-fid': f.id,
      title: facName(f) + ' — ' + STATUS[eff].label, onclick: () => openDetail(f.id) },
      avatar(f, eff),
      el('span', { class: 'story-name', text: facName(f) }),
      el('span', { class: 'sr-only', text: STATUS[eff].label })));
  }
}

// 목록 카드에 미리 보여 주는 돌아가는 길 한 줄(직선거리 기준 어림). 운행 중이면 없음.
function altLine(f) {
  if (effStatus(f) === 'running') return null;
  const alt = findAlternative(f);
  if (!alt) return { key: 'none', text: t('card.noalt') };
  const min = walkMinutes(alt.dist);
  return { key: alt.fac.id + '|' + min, text: t('card.alt', { name: facName(alt.fac), min }) };
}

function renderList(force) {
  const list = sortedFacilities();
  renderStories(list);
  // 바뀐 것이 없으면 다시 그리지 않는다(누르는 도중에 버튼이 사라지지 않게).
  const sig = JSON.stringify(list.map((f) => {
    const d = distFromMe(f);
    const a = altLine(f);
    return [f.id, effStatus(f), noteText(f), fmtUpdated(f), d == null ? null : Math.round(d / 10), watch.has(f.id), a ? a.key : null];
  }));
  if (!force && sig === listSig) return;
  listSig = sig;
  renderSummary();
  $('list-hint').hidden = !(LANG === 'en' && list.some((f) => noteText(f)));
  const ul = $('cards');
  clear(ul);
  for (const f of list) {
    const eff = effStatus(f);
    const d = distFromMe(f);
    const where = [facWhere(f), d != null ? t('card.fromHere', { d: fmtDist(d) }) : null].filter(Boolean).join(' · ');
    const ko = facNameKo(f);
    const a = altLine(f);
    ul.append(el('li', null,
      el('button', { type: 'button', class: 'card is-' + eff, 'data-fid': f.id, onclick: () => openDetail(f.id) },
        el('div', { class: 'post-head' },
          avatar(f, eff, 'sm'),
          el('div', { class: 'post-id' },
            el('div', { class: 'name', text: facName(f) }),
            ko && el('div', { class: 'name-ko', text: ko }),
            where && el('div', { class: 'where', text: where })),
          badge(eff)),
        el('div', { class: 'ago', text: fmtUpdated(f) + (watch.has(f.id) ? ' · ' + t('card.watching') : '') }),
        noteText(f) && el('div', { class: 'note', text: noteText(f) }),
        a && el('div', { class: 'alt-line', text: a.text }))));
  }
}

// ───────────── 돌아가는 길 ─────────────
// 가장 가까운 '운행 중'(의심 아님) 시설
function findAlternative(f) {
  if (!hasCoord(f)) return null;
  let best = null;
  for (const g of facilities) {
    if (g.id === f.id || !hasCoord(g)) continue;
    if (g.status !== 'running' || g.suspected) continue;
    const dist = haversine(f.lat, f.lng, g.lat, g.lng);
    if (!best || dist < best.dist) best = { fac: g, dist };
  }
  return best;
}

const routeKey = (a, b) => a.id + '>' + b.id;

// 보행 경로를 공개 OSRM 서버에 물어본다. 4초 안에 답이 없으면 직선으로 둔다.
async function ensureRoute(f, alt) {
  const key = routeKey(f, alt.fac);
  const cur = routes.get(key);
  if (cur && (cur.state !== 'fail' || Date.now() - cur.at < ROUTE_RETRY_MS)) return;
  routes.set(key, { state: 'pending', at: Date.now() });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ROUTE_TIMEOUT_MS);
  try {
    const url = OSRM_FOOT + f.lng + ',' + f.lat + ';' + alt.fac.lng + ',' + alt.fac.lat
      + '?overview=full&geometries=geojson';
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const route = j && j.code === 'Ok' && j.routes && j.routes[0];
    const coords = route && route.geometry && route.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2 || !(route.duration > 0)) throw new Error('no route');
    routes.set(key, {
      state: 'ok',
      at: Date.now(),
      coords: coords.map((c) => [c[1], c[0]]),     // [경도, 위도] → [위도, 경도]
      minutes: Math.max(1, Math.round(route.duration / 60)),
      // 같은 경로를 0.8 m/s 로 천천히 걸을 때
      slowMinutes: Math.max(1, Math.round(route.distance / WALK_SPEED_MPS / 60)),
      meters: route.distance,
    });
  } catch (e) {
    routes.set(key, { state: 'fail', at: Date.now() });
  } finally {
    clearTimeout(timer);
  }
  if (openId === f.id) { renderDetail(); drawRoute(); }
}

function drawRoute() {
  if (!map) return;
  if (routeLine) { routeLine.remove(); routeLine = null; }
  const f = byId(openId);
  if (!f || !hasCoord(f) || effStatus(f) === 'running') return;
  const alt = findAlternative(f);
  if (!alt) return;
  const r = routes.get(routeKey(f, alt.fac));
  const ok = r && r.state === 'ok';
  const pts = ok ? r.coords : [[f.lat, f.lng], [alt.fac.lat, alt.fac.lng]];
  routeLine = L.polyline(pts, {
    color: '#0b57d0', weight: 6, opacity: 0.9,
    dashArray: ok ? null : '2 12',     // 직선(추정)일 때는 점선
  }).addTo(map);
}

function fitDetail() {
  if (!map) return;
  const f = byId(openId);
  if (!f || !hasCoord(f)) return;
  map.invalidateSize();
  const alt = effStatus(f) !== 'running' ? findAlternative(f) : null;
  if (alt) map.fitBounds(L.latLngBounds([[f.lat, f.lng], [alt.fac.lat, alt.fac.lng]]).pad(0.3), { maxZoom: 17 });
  else map.setView([f.lat, f.lng], 17);
}

function detourBox(f) {
  const box = el('section', { class: 'box detour' }, el('h3', { text: t('detour.title') }));

  // (1) 가장 가까운 운행 중 승강기
  const alt = findAlternative(f);
  if (alt) {
    const r = routes.get(routeKey(f, alt.fac));
    let timeText, basis;
    if (r && r.state === 'ok') {
      timeText = t('detour.routeTime', { min: r.minutes, d: fmtDist(r.meters) })
        + (r.slowMinutes > r.minutes ? t('detour.slow', { min: r.slowMinutes }) : '');
      basis = t('detour.routeBasis');
    } else {
      timeText = t('detour.lineTime', { min: walkMinutes(alt.dist), d: fmtDist(alt.dist) });
      basis = t('detour.lineBasis');
    }
    const altKo = facNameKo(alt.fac);
    box.append(el('div', { class: 'way' },
      el('div', { class: 'small', text: t('detour.nearest') }),
      el('div', { class: 'big', text: facName(alt.fac) }),
      altKo && el('div', { class: 'name-ko', text: altKo }),
      el('div', { text: timeText }),
      alt.dist > FAR_M && el('div', { text: t('detour.far') }),
      el('div', { class: 'small', text: basis }),
      el('p', null, el('button', { type: 'button', class: 'primary', onclick: () => openDetail(alt.fac.id), text: t('detour.view') }))));
  } else {
    box.append(el('div', { class: 'way' },
      el('div', { class: 'big', text: t('detour.none') })));
  }

  // (2) 가까운 버스 정류장 (자료에 있는 것만, 이름은 자료 그대로)
  const stops = (f.bus_stops || []).filter((s) => s && s.name).slice(0, 3);
  if (stops.length) {
    box.append(el('div', { class: 'way' },
      el('div', { class: 'small', text: t('detour.bus') }),
      el('ul', { class: 'plain' }, stops.map((s) =>
        el('li', null, el('b', { text: s.name }), s.dist_m != null ? ' · ' + fmtDist(Number(s.dist_m)) : ''))),
      el('div', { class: 'small', text: t('detour.busNote') })));
  }

  // (3) 계단
  if (f.stairs_count != null) {
    box.append(el('div', { class: 'way' },
      el('div', { class: 'small', text: t('detour.stairsLabel') }),
      el('div', { class: 'big', text: t('detour.stairs', { n: f.stairs_count }) })));
  }
  return box;
}

// ───────────── 자세히 보기 ─────────────
function reportArea(f, eff) {
  if (reportMsg && reportMsg.id === f.id && Date.now() < reportMsg.until) {
    return el('p', { class: 'thanks', role: 'status', text: reportMsg.ok ? t('rep.thanks') : t('rep.fail') });
  }
  if (eff === 'stopped') return null;      // 이미 멈춤으로 표시된 곳은 신고가 필요 없다
  if (confirming) {
    return el('div', { class: 'confirm' },
      el('b', { text: t('rep.confirm') }),
      el('div', { class: 'two' },
        el('button', { type: 'button', class: 'danger', disabled: reportBusy, onclick: () => sendReport(f.id), text: t('rep.yes') }),
        el('button', { type: 'button', onclick: () => { confirming = false; renderDetail(); }, text: t('rep.no') })));
  }
  return el('button', { type: 'button', class: 'danger block report-btn', disabled: reportBusy,
    onclick: () => { confirming = true; renderDetail(); }, text: t('rep.btn') });
}

function infoBox(f, eff) {
  const rows = [];
  if (f.lower_name || f.upper_name) rows.push([f.lower_name, f.upper_name].filter(Boolean).join(' ↔ '));
  if (f.hours) rows.push(t('info.hours', { h: f.hours }));
  if (f.stairs_count != null && eff === 'running') rows.push(t('info.stairs', { n: f.stairs_count }));
  const issues = (f.known_issues || []).filter((k) => k && k.text);
  const approx = f.coord_confidence === 'approx';
  if (!rows.length && !issues.length && !approx) return null;
  const box = el('section', { class: 'box' });
  if (rows.length) box.append(el('ul', { class: 'plain' }, rows.map((x) => el('li', { text: x }))));
  if (issues.length) {
    box.append(el('h3', { text: t('info.issues') }));
    box.append(el('ul', { class: 'plain' }, issues.map((k) => {
      const url = safeUrl(k.url);
      const src = [k.source, k.date].filter(Boolean).join(', ');
      return el('li', null,
        el('span', { text: k.text }),
        src && el('span', { class: 'small' }, ' — ',
          url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: src }) : src));
    })));
  }
  if (approx) box.append(el('p', { class: 'small', text: t('info.approx') }));
  return box;
}

// 이 시설의 자세히 보기에 자료 그대로(한국어)인 글이 있는지
function hasKoreanText(f, eff) {
  return !!(noteText(f) || f.lower_name || f.upper_name || f.hours
    || (f.known_issues || []).some((k) => k && k.text)
    || (eff !== 'running' && (f.bus_stops || []).some((s) => s && s.name)));
}

function detailSignature(f) {
  const alt = effStatus(f) !== 'running' ? findAlternative(f) : null;
  return JSON.stringify([f.id, effStatus(f), noteText(f), fmtUpdated(f), f.reports_since_update,
    alt ? alt.fac.id : null]);
}

function renderDetail() {
  const view = $('detail-view');
  const f = byId(openId);
  if (!f) return;
  detailSig = detailSignature(f);
  const eff = effStatus(f);
  const watching = watch.has(f.id);
  const ko = facNameKo(f);
  $('detail-title').textContent = facName(f);
  clear(view);
  addKids(view,
    el('div', { class: 'detail-head' },
      avatar(f, eff, 'lg'),
      el('div', { class: 'post-id' },
        el('div', { class: 'name', text: facName(f) }),
        ko && el('div', { class: 'name-ko', text: ko }),
        el('div', { class: 'where', text: [facWhere(f), typeName(f.type)].filter(Boolean).join(' · ') }))),
    el('p', { class: 'status-line' }, badge(eff, 'big'), el('span', { class: 'ago', text: fmtUpdated(f) })),
    hasKoreanText(f, eff) && koHint(),
    noteText(f) && el('p', { class: 'note', text: noteText(f) }),
    eff === 'suspected' && el('p', { text: t('detail.suspected', { n: f.reports_since_update }) }),
    eff !== 'running' && detourBox(f),
    el('div', { class: 'actions' },
      reportArea(f, eff),
      el('button', { type: 'button', class: 'block watch-btn' + (watching ? ' on' : ' primary'), 'aria-pressed': watching ? 'true' : 'false',
        onclick: () => toggleWatch(f.id), text: watching ? t('watch.on') : t('watch.off') }),
      el('p', { class: 'small', text: t('watch.note') })),
    infoBox(f, eff));
}

function syncDetail() {
  const f = byId(openId);
  if (!f) { closeDetail(); return; }
  renderDetail();
  drawRoute();
  const eff = effStatus(f);
  const alt = hasCoord(f) && eff !== 'running' ? findAlternative(f) : null;
  // 상태나 돌아갈 곳이 바뀌었을 때만 지도를 다시 맞춘다(보는 도중에 지도가 움직이지 않게).
  const fitKey = f.id + '|' + eff + '|' + (alt ? alt.fac.id : '');
  if (fitKey !== lastFitKey) { fitDetail(); lastFitKey = fitKey; }
  if (alt) ensureRoute(f, alt);
}

// 목록 화면 조각(바로 가기 줄)과 자세히 보기 조각(뒤로 가기 줄)을 바꿔 보여 준다
function showDetailChrome(on) {
  $('stories').hidden = on;
  $('detail-bar').hidden = !on;
}

// mode: 'push'(기본, 뒤로 가기로 닫을 수 있게) | 'none'
function openDetail(id, mode) {
  if (!byId(id)) return;
  const wasOpen = openId != null;
  openId = id;
  confirming = false;
  $('list-view').hidden = true;
  $('detail-view').hidden = false;
  showDetailChrome(true);
  if (mode !== 'none') {
    const url = '#f=' + encodeURIComponent(id);
    if (wasOpen && history.state && history.state.detail) history.replaceState({ detail: id }, '', url);
    else history.pushState({ detail: id }, '', url);
  }
  lastFitKey = null;
  syncDetail();
  updateMarkers();
  window.scrollTo(0, 0);
}

function closeDetail() {
  openId = null;
  confirming = false;
  $('detail-view').hidden = true;
  $('list-view').hidden = false;
  showDetailChrome(false);
  if (routeLine) { routeLine.remove(); routeLine = null; }
  updateMarkers();
  renderList(true);
  if (map) { map.invalidateSize(); fitAll(); }
}

function goBack() {
  if (history.state && history.state.detail) history.back();   // popstate 에서 닫힌다
  else { history.replaceState(null, '', location.pathname); closeDetail(); }
}

// 주소의 #f=시설id
function idFromHash() {
  const m = /^#f=(.+)$/.exec(location.hash);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

window.addEventListener('popstate', (e) => {
  const id = (e.state && e.state.detail) || idFromHash();
  if (id && byId(id)) openDetail(id, 'none');
  else closeDetail();
});

// ───────────── 멈췄어요 신고 ─────────────
async function sendReport(id) {
  if (reportBusy) return;
  reportBusy = true;
  confirming = false;
  renderDetail();
  try {
    await apiPost('/api/report', { facility_id: id });
    reportMsg = { id, ok: true, until: Date.now() + 30000 };   // 30초 동안 다시 누르지 못하게
    setConn(true);
  } catch (e) {
    reportMsg = { id, ok: false, until: Date.now() + 6000 };
  }
  reportBusy = false;
  const until = reportMsg.until;
  setTimeout(() => { if (openId === id && reportMsg && reportMsg.until === until) renderDetail(); }, until - Date.now() + 50);
  await refresh();
  if (openId === id) syncDetail();
}

// ───────────── 알림 받기 ─────────────
async function toggleWatch(id) {
  const f = byId(id);
  if (watch.has(id)) {
    watch.delete(id);
    delete lastSeen[id];
  } else {
    watch.add(id);
    if (f) lastSeen[id] = effStatus(f);
    // 브라우저 알림 허락을 한 번 물어본다(거절해도 화면 위 띠는 뜬다).
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch (e) { /* 무시 */ }
    }
  }
  store.set('sanbok.watch', Array.from(watch));
  store.set('sanbok.lastSeen', lastSeen);
  if (openId === id) renderDetail();
  renderList(true);
}

function changeMessage(f, eff) {
  const name = facName(f);
  if (eff === 'stopped') return t('chg.stopped', { name });
  if (eff === 'suspected') return t('chg.suspected', { name });
  if (eff === 'maintenance') return t('chg.maintenance', { name });
  return t('chg.running', { name });
}

function alertChange(f, eff) {
  const text = changeMessage(f, eff);
  const box = $('banners');
  for (const old of Array.from(box.children)) {
    if (old.dataset.fid === f.id) old.remove();
  }
  const b = el('div', { class: 'banner ' + STATUS[eff].cls, role: 'alert', 'data-fid': f.id });
  b.append(
    el('button', { type: 'button', class: 'msg', onclick: () => { b.remove(); openDetail(f.id); }, text }),
    el('button', { type: 'button', class: 'close', onclick: () => b.remove(), text: t('banner.close') }));
  box.append(b);
  if (navigator.vibrate) { try { navigator.vibrate([300, 150, 300]); } catch (e) { /* 무시 */ } }
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(t('app.name'), { body: text, tag: 'sanbok-' + f.id }); } catch (e) { /* 일부 휴대폰 브라우저는 지원하지 않음 */ }
  }
}

function checkWatched() {
  let dirty = false;
  for (const id of watch) {
    const f = byId(id);
    if (!f) continue;
    const eff = effStatus(f);
    const prev = lastSeen[id];
    if (prev && prev !== eff) alertChange(f, eff);
    if (prev !== eff) { lastSeen[id] = eff; dirty = true; }
  }
  if (dirty) store.set('sanbok.lastSeen', lastSeen);
}

// ───────────── 내 위치 ─────────────
function locate() {
  const msg = $('geo-msg');
  if (!navigator.geolocation) { msg.textContent = t('geo.none'); return; }
  msg.textContent = t('geo.finding');
  navigator.geolocation.getCurrentPosition((pos) => {
    userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    msg.textContent = t('geo.done');
    if (map) {
      if (meMarker) meMarker.remove();
      meMarker = L.marker([userPos.lat, userPos.lng], {
        icon: L.divIcon({ className: '', html: '<div class="pin-me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
        title: t('geo.me'), alt: t('geo.me'), interactive: false,
      }).addTo(map);
    }
    renderList(true);
  }, () => {
    msg.textContent = t('geo.fail');
  }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
}

// ───────────── 주기적 갱신 ─────────────
async function refresh() {
  let data;
  try {
    data = await apiGet('/api/facilities');
    setConn(true);
  } catch (e) {
    setConn(false);
    return false;
  }
  facilities = Array.isArray(data) ? data : (data && data.facilities) || [];
  checkWatched();
  renderList(false);
  updateMarkers();
  if (openId) {
    const f = byId(openId);
    if (!f) closeDetail();
    else if (detailSignature(f) !== detailSig) syncDetail();
  }
  return true;
}

async function loop() {
  await refresh();
  setTimeout(loop, POLL_MS);
}

async function start() {
  initMap();
  $('btn-locate').addEventListener('click', locate);
  $('btn-back').addEventListener('click', goBack);
  // 화면 폭이 바뀌어 지도 상자 크기가 달라지면(휴대폰 ↔ 넓은 화면) 지도 타일을 다시 채운다
  if (window.matchMedia) {
    const mq = window.matchMedia('(min-width: 900px)');
    const fix = () => { if (map) map.invalidateSize(); };
    if (mq.addEventListener) mq.addEventListener('change', fix);
  }
  showSampleNotice();
  await refresh();
  // 주소에 #f=시설id 가 있으면 바로 그 시설을 연다
  const id = idFromHash();
  if (id && byId(id)) openDetail(id, 'none');
  setTimeout(loop, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

if (typeof document !== 'undefined') start();
