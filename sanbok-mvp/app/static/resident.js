'use strict';
/* 주민 화면: 지도 + 목록 + 자세히 보기(돌아가는 길, 멈췄어요 신고, 알림 받기) */

const POLL_MS = 5000;            // 5초마다 상태 확인
const ROUTE_TIMEOUT_MS = 4000;   // 보행 경로 서버 응답 대기
const ROUTE_RETRY_MS = 60000;    // 실패한 경로는 1분 뒤에만 다시 시도 (공용 서버에 부담 주지 않기)
const OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
const FAR_M = 1000;              // 이보다 멀면 '걸어가기에는 멉니다'
const BUSAN_CENTER = [35.115, 129.035];

const $ = (id) => document.getElementById(id);

let facilities = [];
let listSig = '';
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
    box.textContent = '지도를 불러오지 못했습니다. 아래 목록은 그대로 쓸 수 있습니다.';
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
        title: f.name + ' — ' + STATUS[eff].label,
        alt: f.name + ' ' + STATUS[eff].label,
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
  if (n.stopped) parts.push('멈춤 ' + n.stopped + '곳');
  if (n.suspected) parts.push('멈춤 의심 ' + n.suspected + '곳');
  if (n.maintenance) parts.push('점검 ' + n.maintenance + '곳');
  parts.push('운행 중 ' + n.running + '곳');
  $('summary').textContent = facilities.length ? parts.join(' · ') : '등록된 승강기가 없습니다.';
}

function renderList(force) {
  const list = sortedFacilities();
  // 바뀐 것이 없으면 다시 그리지 않는다(누르는 도중에 버튼이 사라지지 않게).
  const sig = JSON.stringify(list.map((f) => {
    const d = distFromMe(f);
    return [f.id, effStatus(f), noteText(f), fmtUpdated(f), d == null ? null : Math.round(d / 10), watch.has(f.id)];
  }));
  if (!force && sig === listSig) return;
  listSig = sig;
  renderSummary();
  const ul = $('cards');
  clear(ul);
  for (const f of list) {
    const eff = effStatus(f);
    const d = distFromMe(f);
    const where = [whereText(f), d != null ? '여기서 ' + fmtDist(d) : null].filter(Boolean).join(' · ');
    ul.append(el('li', null,
      el('button', { type: 'button', class: 'card is-' + eff, onclick: () => openDetail(f.id) },
        el('div', { class: 'row' },
          el('div', { class: 'name', text: f.name }),
          badge(eff)),
        where && el('div', { class: 'where', text: where }),
        el('div', { class: 'ago', text: fmtUpdated(f) + (watch.has(f.id) ? ' · 알림 받는 중' : '') }),
        noteText(f) && el('div', { class: 'note', text: noteText(f) }))));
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
    if (!Array.isArray(coords) || coords.length < 2 || !(route.duration > 0)) throw new Error('경로 없음');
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
  const box = el('section', { class: 'box detour' }, el('h3', { text: '돌아가는 길' }));

  // (1) 가장 가까운 운행 중 승강기
  const alt = findAlternative(f);
  if (alt) {
    const r = routes.get(routeKey(f, alt.fac));
    let timeText, basis;
    if (r && r.state === 'ok') {
      timeText = '걸어서 약 ' + r.minutes + '분 · ' + fmtDist(r.meters)
        + (r.slowMinutes > r.minutes ? ' (천천히 걸으면 약 ' + r.slowMinutes + '분)' : '');
      basis = '보행 경로 기준 추정(OpenStreetMap), 경사 미반영';
    } else {
      timeText = '걸어서 약 ' + walkMinutes(alt.dist) + '분 · 직선 ' + fmtDist(alt.dist);
      basis = '직선거리 기준 추정, 경사 미반영';
    }
    box.append(el('div', { class: 'way' },
      el('div', { class: 'small', text: '가장 가까운 운행 중 승강기' }),
      el('div', { class: 'big', text: alt.fac.name }),
      el('div', { text: timeText }),
      alt.dist > FAR_M && el('div', { text: '걸어가기에는 멉니다.' }),
      el('div', { class: 'small', text: basis }),
      el('p', null, el('button', { type: 'button', onclick: () => openDetail(alt.fac.id), text: '이 승강기 보기' }))));
  } else {
    box.append(el('div', { class: 'way' },
      el('div', { class: 'big', text: '지금 운행 중인 다른 승강기가 없습니다.' })));
  }

  // (2) 가까운 버스 정류장 (자료에 있는 것만)
  const stops = (f.bus_stops || []).filter((s) => s && s.name).slice(0, 3);
  if (stops.length) {
    box.append(el('div', { class: 'way' },
      el('div', { class: 'small', text: '가까운 버스 정류장' }),
      el('ul', { class: 'plain' }, stops.map((s) =>
        el('li', null, el('b', { text: s.name }), s.dist_m != null ? ' · ' + fmtDist(Number(s.dist_m)) : ''))),
      el('div', { class: 'small', text: '도착 정보는 아직 연동 전' })));
  }

  // (3) 계단
  if (f.stairs_count != null) {
    box.append(el('div', { class: 'way' },
      el('div', { class: 'small', text: '걸어서 오르내리면' }),
      el('div', { class: 'big', text: '계단 ' + f.stairs_count + '개' })));
  }
  return box;
}

// ───────────── 자세히 보기 ─────────────
function reportArea(f, eff) {
  if (reportMsg && reportMsg.id === f.id && Date.now() < reportMsg.until) {
    return el('p', { class: 'thanks', role: 'status', text: reportMsg.ok
      ? '알려 주셔서 고맙습니다. 두 분 이상 알리면 ‘멈춤 의심’으로 표시됩니다.'
      : '보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.' });
  }
  if (eff === 'stopped') return null;      // 이미 멈춤으로 표시된 곳은 신고가 필요 없다
  if (confirming) {
    return el('div', { class: 'confirm' },
      el('b', { text: '정말 멈춰 있나요?' }),
      el('div', { class: 'two' },
        el('button', { type: 'button', class: 'danger', disabled: reportBusy, onclick: () => sendReport(f.id), text: '네, 멈췄어요' }),
        el('button', { type: 'button', onclick: () => { confirming = false; renderDetail(); }, text: '아니요' })));
  }
  return el('button', { type: 'button', class: 'danger block report-btn', disabled: reportBusy,
    onclick: () => { confirming = true; renderDetail(); }, text: '멈췄어요' });
}

function infoBox(f, eff) {
  const rows = [];
  if (f.lower_name || f.upper_name) rows.push([f.lower_name, f.upper_name].filter(Boolean).join(' ↔ '));
  if (f.hours) rows.push('운행 시간 ' + f.hours);
  if (f.stairs_count != null && eff === 'running') rows.push('옆 계단 ' + f.stairs_count + '개');
  const issues = (f.known_issues || []).filter((k) => k && k.text);
  const approx = f.coord_confidence === 'approx';
  if (!rows.length && !issues.length && !approx) return null;
  const box = el('section', { class: 'box' });
  if (rows.length) box.append(el('ul', { class: 'plain' }, rows.map((t) => el('li', { text: t }))));
  if (issues.length) {
    box.append(el('h3', { text: '알려진 문제' }));
    box.append(el('ul', { class: 'plain' }, issues.map((k) => {
      const url = safeUrl(k.url);
      const src = [k.source, k.date].filter(Boolean).join(', ');
      return el('li', null,
        el('span', { text: k.text }),
        src && el('span', { class: 'small' }, ' — ',
          url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: src }) : src));
    })));
  }
  if (approx) box.append(el('p', { class: 'small', text: '위치는 대략적입니다.' }));
  return box;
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
  clear(view);
  addKids(view,
    el('p', null, el('button', { type: 'button', class: 'block', onclick: goBack, text: '← 목록으로' })),
    el('div', { class: 'detail-head' },
      el('div', { class: 'name', text: f.name }),
      el('div', { class: 'where', text: [whereText(f), f.type].filter(Boolean).join(' · ') })),
    el('p', null, badge(eff, 'big')),
    el('p', { class: 'ago', text: fmtUpdated(f) }),
    noteText(f) && el('p', { class: 'note', text: noteText(f) }),
    eff === 'suspected' && el('p', { text: '주민 ' + f.reports_since_update + '명이 멈췄다고 알렸습니다. 안내원이 아직 확인하지 않았습니다.' }),
    eff !== 'running' && detourBox(f),
    el('div', { class: 'actions' },
      reportArea(f, eff),
      el('button', { type: 'button', class: 'block' + (watching ? ' on' : ''), 'aria-pressed': watching ? 'true' : 'false',
        onclick: () => toggleWatch(f.id), text: watching ? '알림 받는 중 (누르면 끔)' : '알림 받기' }),
      el('p', { class: 'small', text: '이 화면을 열어 두면 상태가 바뀔 때 알려 드립니다. 문자·카카오톡 알림은 아직 만들지 않았습니다.' })),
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

// mode: 'push'(기본, 뒤로 가기로 닫을 수 있게) | 'none'
function openDetail(id, mode) {
  if (!byId(id)) return;
  const wasOpen = openId != null;
  openId = id;
  confirming = false;
  $('list-view').hidden = true;
  $('detail-view').hidden = false;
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
  if (eff === 'stopped') return f.name + ' 멈췄습니다 · 돌아가는 길 보기';
  if (eff === 'suspected') return f.name + ' 멈췄다는 신고가 있습니다';
  if (eff === 'maintenance') return f.name + ' 점검 중입니다 · 돌아가는 길 보기';
  return f.name + ' 다시 운행합니다';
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
    el('button', { type: 'button', class: 'close', onclick: () => b.remove(), text: '닫기' }));
  box.append(b);
  if (navigator.vibrate) { try { navigator.vibrate([300, 150, 300]); } catch (e) { /* 무시 */ } }
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('산복도로 승강기 알림', { body: text, tag: 'sanbok-' + f.id }); } catch (e) { /* 일부 휴대폰 브라우저는 지원하지 않음 */ }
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
  if (!navigator.geolocation) { msg.textContent = '이 기기에서는 위치를 쓸 수 없습니다. 그대로 보여 드립니다.'; return; }
  msg.textContent = '위치를 찾는 중…';
  navigator.geolocation.getCurrentPosition((pos) => {
    userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    msg.textContent = '멈춘 곳을 맨 위에, 그다음 가까운 순서로 보여 드립니다.';
    if (map) {
      if (meMarker) meMarker.remove();
      meMarker = L.marker([userPos.lat, userPos.lng], {
        icon: L.divIcon({ className: '', html: '<div class="pin-me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
        title: '내 위치', alt: '내 위치', interactive: false,
      }).addTo(map);
    }
    renderList(true);
  }, () => {
    msg.textContent = '위치를 알 수 없습니다. 그대로 보여 드립니다.';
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
  showSampleNotice();
  await refresh();
  // 주소에 #f=시설id 가 있으면 바로 그 시설을 연다
  const id = idFromHash();
  if (id && byId(id)) openDetail(id, 'none');
  setTimeout(loop, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

if (typeof document !== 'undefined') start();
