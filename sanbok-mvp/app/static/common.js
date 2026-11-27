'use strict';
/* 세 화면이 함께 쓰는 도우미. 프레임워크 없음. */

// ── 언어 (ko / en) ──
const LANG_KEY = 'sanbok.lang';

// 저장된 값 → 없으면 브라우저 언어가 한국어일 때 ko, 아니면 en
function getLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'ko' || v === 'en') return v;
  } catch (e) { /* 저장소가 막혀 있으면 브라우저 언어로 */ }
  const nav = (typeof navigator !== 'undefined' && navigator.language) || 'ko';
  return /^ko/i.test(nav) ? 'ko' : 'en';
}

// 언어를 바꾸고 같은 주소(# 뒤 포함)로 다시 연다
function setLang(lang) {
  if (lang !== 'ko' && lang !== 'en') return;
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* 무시 */ }
  if (typeof location !== 'undefined') location.reload();
}

const LANG = getLang();
const LOCALE = LANG === 'en' ? 'en-US' : 'ko-KR';
const NAMES = (typeof NAMES_EN !== 'undefined' && NAMES_EN) || { facility: {}, gu: {}, dong: {}, type: {} };

const I18N = {
  ko: {
    'app.name': '산복도로 승강기 알림',
    'title.home': '산복도로 승강기 알림',
    'title.staff': '산복도로 승강기 알림 — 안내원',
    'title.admin': '산복도로 승강기 알림 — 관리',
    'brand.sub': '산복도로 승강기 알림',
    'brand.home': '산복도로 승강기 알림 처음으로',
    'lang.label': '언어',
    'nav.label': '화면 이동',
    'tab.home': '주민',
    'tab.staff': '안내원',
    'tab.admin': '관리',
    'conn': '연결이 끊겼습니다. 다시 연결하는 중…',
    'sample': '지금은 [예시] 자료로 보여 드립니다. 실제 시설이 아닙니다.',
    'foot.note': '해커톤 시연용 화면입니다 · 운행 상태는 현장 안내원이 직접 입력하며, 기계에서 읽어 온 값이 아닙니다 · 지도 © OpenStreetMap contributors',
    'hint.ko': '아래 내용은 한국어로 적혀 있습니다.',
    'demo.tag': '시연용 · 로그인 없음',

    'st.running': '운행 중',
    'st.stopped': '멈춤',
    'st.maintenance': '점검',
    'st.suspected': '멈춤 의심',

    'ago.now': '방금',
    'ago.min': '{n}분 전',
    'ago.hour': '{n}시간 전',
    'ago.day': '{n}일 전',
    'upd.seedDemo': '현장 확인 전 (초기값)',
    'upd.seedSrc': '공개 자료 기준',
    'upd.ago': '{ago} 갱신',
    'dur.zero': '0분',
    'dur.under1': '1분 미만',
    'dur.min': '{m}분',
    'dur.hm': '{h}시간 {m}분',

    // 주민 화면
    'lead': '멈춘 걸 미리 알리고, 돌아가는 길을 알려 드립니다.',
    'map.aria': '승강기 위치 지도',
    'map.fail': '지도를 불러오지 못했습니다. 아래 목록은 그대로 쓸 수 있습니다.',
    'stories.aria': '승강기 바로 가기',
    'list.aria': '승강기 목록',
    'detail.aria': '승강기 자세히 보기',
    'legend.aria': '지도 색 설명',
    'loading': '불러오는 중…',
    'locate': '📍 내 위치로 정렬',
    'sum.stopped': '멈춤 {n}곳',
    'sum.suspected': '멈춤 의심 {n}곳',
    'sum.maintenance': '점검 {n}곳',
    'sum.running': '운행 중 {n}곳',
    'sum.none': '등록된 승강기가 없습니다.',
    'card.fromHere': '여기서 {d}',
    'card.watching': '알림 받는 중',
    'card.alt': '➡️ {name} · 걸어서 약 {min}분',
    'card.noalt': '➡️ 지금 운행 중인 다른 승강기가 없습니다',
    'detour.title': '🧭 돌아가는 길',
    'detour.nearest': '가장 가까운 운행 중 승강기',
    'detour.routeTime': '걸어서 약 {min}분 · {d}',
    'detour.slow': ' (천천히 걸으면 약 {min}분)',
    'detour.routeBasis': '보행 경로 기준 추정(OpenStreetMap), 경사 미반영',
    'detour.lineTime': '걸어서 약 {min}분 · 직선 {d}',
    'detour.lineBasis': '직선거리 기준 추정, 경사 미반영',
    'detour.far': '걸어가기에는 멉니다.',
    'detour.view': '이 승강기 보기',
    'detour.none': '지금 운행 중인 다른 승강기가 없습니다.',
    'detour.bus': '가까운 버스 정류장',
    'detour.busNote': '도착 정보는 아직 연동 전',
    'detour.stairsLabel': '걸어서 오르내리면',
    'detour.stairs': '계단 {n}개',
    'rep.thanks': '알려 주셔서 고맙습니다. 두 분 이상 알리면 ‘멈춤 의심’으로 표시됩니다.',
    'rep.fail': '보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    'rep.confirm': '정말 멈춰 있나요?',
    'rep.yes': '네, 멈췄어요',
    'rep.no': '아니요',
    'rep.btn': '⚠️ 멈췄어요',
    'info.hours': '운행 시간 {h}',
    'info.stairs': '옆 계단 {n}개',
    'info.issues': '알려진 문제',
    'info.approx': '위치는 대략적입니다.',
    'detail.back': '목록으로',
    'detail.suspected': '주민 {n}명이 멈췄다고 알렸습니다. 안내원이 아직 확인하지 않았습니다.',
    'watch.on': '🔔 알림 받는 중 (누르면 끔)',
    'watch.off': '🔔 알림 받기',
    'watch.note': '이 화면을 열어 두면 상태가 바뀔 때 알려 드립니다. 문자·카카오톡 알림은 아직 만들지 않았습니다.',
    'chg.stopped': '{name} 멈췄습니다 · 돌아가는 길 보기',
    'chg.suspected': '{name} 멈췄다는 신고가 있습니다',
    'chg.maintenance': '{name} 점검 중입니다 · 돌아가는 길 보기',
    'chg.running': '{name} 다시 운행합니다',
    'banner.close': '닫기',
    'geo.none': '이 기기에서는 위치를 쓸 수 없습니다. 그대로 보여 드립니다.',
    'geo.finding': '위치를 찾는 중…',
    'geo.done': '멈춘 곳을 맨 위에, 그다음 가까운 순서로 보여 드립니다.',
    'geo.fail': '위치를 알 수 없습니다. 그대로 보여 드립니다.',
    'geo.me': '내 위치',

    // 안내원 화면
    'staff.h1': '안내원 화면',
    'staff.lead': '지금 상태를 한 번만 눌러 주세요.',
    'staff.pick': '어느 승강기를 맡고 계신가요?',
    'staff.cur': '지금 표시:',
    'staff.noteLabel': '메모 (안 써도 됩니다)',
    'staff.notePh': '예: 부품 교체, 오후 3시 다시 운행',
    'btn.running': '운행 중',
    'btn.stopped': '멈춤',
    'btn.maintenance': '점검 예정',
    'staff.change': '다른 승강기 고르기',
    'staff.foot': '누르면 바로 주민 화면에 반영됩니다. 잘못 눌렀으면 맞는 버튼을 다시 누르면 됩니다.',
    'staff.memo': '메모: {t}',
    'staff.reports': '최근 1시간 주민 신고 {n}건',
    'staff.check': ' — 확인해 주세요',
    'staff.saved': '저장했습니다: {label} · {time}',
    'staff.savedNote': ' · 메모: {t}',
    'staff.saveFail': '저장하지 못했습니다. 다시 눌러 주세요.',

    // 관리 화면
    'admin.h1': '관리 화면',
    'admin.lead': '승강기별 멈춤 이력과 주민 신고를 봅니다.',
    'admin.h2fac': '승강기별 현황',
    'admin.h2log': '기록 (최신순)',
    'th.fac': '승강기',
    'th.where': '구·동',
    'th.status': '지금 상태',
    'th.stops': '멈춤 횟수',
    'th.stopTime': '멈춘 시간 합계',
    'th.changed': '마지막 변경',
    'th.reports': '주민 신고(1시간)',
    'th.time': '시각',
    'th.kind': '종류',
    'th.state': '상태',
    'th.note': '메모',
    'th.actor': '입력',
    'admin.note1': '멈춤 횟수·시간은 이 화면에 입력된 기록으로만 셉니다. 실제 고장 통계가 아닙니다.',
    'admin.note2': '은 확인 없이 ‘운행 중’으로 넣어 둔 값,',
    'admin.note3': '는 공지·기사에 나온 상태를 옮긴 값입니다.',
    'admin.filter': '승강기',
    'admin.all': '전체',
    'admin.reset': '시연 초기화',
    'kpi.fac': '승강기',
    'kpi.stopped': '지금 멈춤',
    'kpi.suspected': '멈춤 의심',
    'kpi.maintenance': '점검',
    'kpi.stops': '멈춤 횟수 합계',
    'kpi.stopTime': '멈춘 시간 합계',
    'kpi.reports': '주민 신고(1시간)',
    'u.place': '{n}곳',
    'u.times': '{n}회',
    'u.cases': '{n}건',
    'tag.demo': '시연',
    'tag.seed': '초기값',
    'tag.src': '공개 자료',
    'actor.staff': '안내원·담당자',
    'actor.resident': '주민',
    'actor.seed': '초기 입력',
    'kind.report': '주민 신고',
    'kind.status': '상태 입력',
    'ev.stopped': '멈췄어요',
    'admin.noFac': '등록된 승강기가 없습니다.',
    'admin.noEvents': '기록이 없습니다.',
    'admin.confirm': '모든 기록을 지우고 처음 상태로 되돌립니다. 계속할까요?',
    'admin.resetDone': '초기화했습니다 (기록 {deleted}건 삭제, 초기값 {seeded}건 입력).',
    'admin.resetFail': '초기화하지 못했습니다.',
  },
  en: {
    'app.name': 'Sanbok Lift',
    'title.home': 'Sanbok Lift — Busan hillside elevators',
    'title.staff': 'Sanbok Lift — Staff',
    'title.admin': 'Sanbok Lift — Admin',
    'brand.sub': 'Busan hillside elevator status',
    'brand.home': 'Sanbok Lift home',
    'lang.label': 'Language',
    'nav.label': 'Screens',
    'tab.home': 'Home',
    'tab.staff': 'Staff',
    'tab.admin': 'Admin',
    'conn': 'Connection lost. Reconnecting…',
    'sample': 'Showing [sample] data now. These are not real facilities.',
    'foot.note': 'Hackathon demo · Status is entered by on-site attendants, not read from the machines · Map © OpenStreetMap contributors',
    'hint.ko': 'Details below are in Korean.',
    'demo.tag': 'Demo · no login',

    'st.running': 'Running',
    'st.stopped': 'Stopped',
    'st.maintenance': 'Maintenance',
    'st.suspected': 'Maybe stopped',

    'ago.now': 'just now',
    'ago.min': '{n} min ago',
    'ago.hour': '{n} hr ago',
    'ago.day': '{n} days ago',
    'ago.day.one': '1 day ago',
    'upd.seedDemo': 'Not checked on site yet (default)',
    'upd.seedSrc': 'From a public notice',
    'upd.ago': 'Updated {ago}',
    'dur.zero': '0 min',
    'dur.under1': 'under 1 min',
    'dur.min': '{m} min',
    'dur.hm': '{h} hr {m} min',

    'lead': 'See which elevators are stopped before you get there, and how to go around.',
    'map.aria': 'Map of elevators',
    'map.fail': 'The map could not load. You can still use the list below.',
    'stories.aria': 'Elevators',
    'list.aria': 'Elevator list',
    'detail.aria': 'Elevator details',
    'legend.aria': 'Map colours',
    'loading': 'Loading…',
    'locate': '📍 Sort by my location',
    'sum.stopped': '{n} stopped',
    'sum.suspected': '{n} maybe stopped',
    'sum.maintenance': '{n} in maintenance',
    'sum.running': '{n} running',
    'sum.none': 'No elevators registered.',
    'card.fromHere': '{d} from you',
    'card.watching': 'Alerts on',
    'card.alt': '➡️ {name} · about {min} min walk',
    'card.noalt': '➡️ No other elevator is running now',
    'detour.title': '🧭 Way around',
    'detour.nearest': 'Nearest running elevator',
    'detour.routeTime': 'About {min} min walk · {d}',
    'detour.slow': ' (about {min} min at a slow pace)',
    'detour.routeBasis': 'Estimate from a walking route (OpenStreetMap). Slopes are not counted.',
    'detour.lineTime': 'About {min} min walk · {d} in a straight line',
    'detour.lineBasis': 'Estimate from straight-line distance. Slopes are not counted.',
    'detour.far': 'This is far to walk.',
    'detour.view': 'See this elevator',
    'detour.none': 'No other elevator is running now.',
    'detour.bus': 'Bus stops nearby',
    'detour.busNote': 'Arrival times are not connected yet',
    'detour.stairsLabel': 'If you walk instead',
    'detour.stairs': '{n} stairs',
    'rep.thanks': 'Thank you for telling us. When two or more people report, it shows as “Maybe stopped”.',
    'rep.fail': 'Could not send. Please tap again in a moment.',
    'rep.confirm': 'Is it really stopped?',
    'rep.yes': 'Yes, it’s stopped',
    'rep.no': 'No',
    'rep.btn': '⚠️ It’s stopped',
    'info.hours': 'Hours: {h}',
    'info.stairs': 'Stairs next to it: {n}',
    'info.issues': 'Known issues',
    'info.approx': 'The location is approximate.',
    'detail.back': 'Back to list',
    'detail.suspected': '{n} people reported it stopped. The attendant has not checked yet.',
    'watch.on': '🔔 Alerts on (tap to turn off)',
    'watch.off': '🔔 Get alerts',
    'watch.note': 'Keep this page open and we will tell you when the status changes. Text message and KakaoTalk alerts are not built yet.',
    'chg.stopped': '{name} has stopped · See the way around',
    'chg.suspected': '{name}: people report it stopped',
    'chg.maintenance': '{name} is in maintenance · See the way around',
    'chg.running': '{name} is running again',
    'banner.close': 'Close',
    'geo.none': 'Location is not available on this device. The list stays as it is.',
    'geo.finding': 'Finding your location…',
    'geo.done': 'Stopped ones first, then the nearest ones.',
    'geo.fail': 'Could not get your location. The list stays as it is.',
    'geo.me': 'My location',

    'staff.h1': 'Attendant screen',
    'staff.lead': 'Tap the current status once.',
    'staff.pick': 'Which elevator are you in charge of?',
    'staff.cur': 'Shown now:',
    'staff.noteLabel': 'Note (optional)',
    'staff.notePh': 'e.g. part replacement, running again at 3 pm',
    'btn.running': 'Running',
    'btn.stopped': 'Stopped',
    'btn.maintenance': 'Maintenance',
    'staff.change': 'Choose another elevator',
    'staff.foot': 'Your tap shows on the resident screen right away. If you tapped the wrong one, just tap the right button.',
    'staff.memo': 'Note: {t}',
    'staff.reports': 'Resident reports in the last hour: {n}',
    'staff.check': ' — please check',
    'staff.saved': 'Saved: {label} · {time}',
    'staff.savedNote': ' · Note: {t}',
    'staff.saveFail': 'Could not save. Please tap again.',

    'admin.h1': 'Admin screen',
    'admin.lead': 'Stop history and resident reports for each elevator.',
    'admin.h2fac': 'Status by elevator',
    'admin.h2log': 'Log (newest first)',
    'th.fac': 'Elevator',
    'th.where': 'Area',
    'th.status': 'Status now',
    'th.stops': 'Stops',
    'th.stopTime': 'Total time stopped',
    'th.changed': 'Last change',
    'th.reports': 'Reports (1 hr)',
    'th.time': 'Time',
    'th.kind': 'Type',
    'th.state': 'Status',
    'th.note': 'Note',
    'th.actor': 'Entered by',
    'admin.note1': 'Stops and times only count what was entered in this app. They are not real breakdown statistics.',
    'admin.note2': '= set to “Running” without an on-site check;',
    'admin.note3': '= status copied from a public notice or news article.',
    'admin.filter': 'Elevator',
    'admin.all': 'All',
    'admin.reset': 'Reset demo',
    'kpi.fac': 'Elevators',
    'kpi.stopped': 'Stopped now',
    'kpi.suspected': 'Maybe stopped',
    'kpi.maintenance': 'Maintenance',
    'kpi.stops': 'Total stops',
    'kpi.stopTime': 'Total time stopped',
    'kpi.reports': 'Reports (1 hr)',
    'u.place': '{n}',
    'u.times': '{n}',
    'u.cases': '{n}',
    'tag.demo': 'Demo',
    'tag.seed': 'Default',
    'tag.src': 'Public notice',
    'actor.staff': 'Attendant',
    'actor.resident': 'Resident',
    'actor.seed': 'Initial entry',
    'kind.report': 'Resident report',
    'kind.status': 'Status update',
    'ev.stopped': 'It’s stopped',
    'admin.noFac': 'No elevators registered.',
    'admin.noEvents': 'No records.',
    'admin.confirm': 'This deletes all records and goes back to the starting state. Continue?',
    'admin.resetDone': 'Reset done ({deleted} records deleted, {seeded} starting values entered).',
    'admin.resetFail': 'Could not reset.',
  },
};

// 글귀 찾기. {이름} 자리에 vars 값을 넣는다. 고른 언어에 없으면 한국어, 그것도 없으면 키 그대로.
function t(key, vars) {
  let s = (I18N[LANG] || I18N.ko)[key];
  if (s == null) s = I18N.ko[key];
  if (s == null) return key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  return s;
}

// HTML 에 적어 둔 data-i18n* 을 고른 언어로 채우고, 언어 단추를 연결한다.
function applyI18n() {
  document.documentElement.lang = LANG;
  const titleKey = document.body && document.body.getAttribute('data-title-key');
  if (titleKey) document.title = t(titleKey);
  for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = t(n.getAttribute('data-i18n'));
  for (const n of document.querySelectorAll('[data-i18n-placeholder]')) n.setAttribute('placeholder', t(n.getAttribute('data-i18n-placeholder')));
  for (const n of document.querySelectorAll('[data-i18n-aria-label]')) n.setAttribute('aria-label', t(n.getAttribute('data-i18n-aria-label')));
  for (const b of document.querySelectorAll('[data-lang]')) {
    const lang = b.getAttribute('data-lang');
    const on = lang === LANG;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('click', () => { if (!on) setLang(lang); });
  }
}

// ── 표시 이름 (영어 모드에서는 영어 이름, 자료에 없는 값은 한국어 그대로) ──
function facName(f) {
  if (!f) return '';
  return (LANG === 'en' && NAMES.facility[f.id]) || f.name || '';
}

// 영어 모드에서 영어 이름 아래 작게 보여 줄 한국어 이름(현장 표지판과 맞춰 볼 수 있게)
function facNameKo(f) {
  return f && LANG === 'en' && NAMES.facility[f.id] ? (f.name || '') : '';
}

function facNameById(id, fallback) {
  return (LANG === 'en' && NAMES.facility[id]) || fallback || '';
}

function typeName(type) {
  if (!type) return '';
  return (LANG === 'en' && NAMES.type[type]) || type;
}

function facWhere(f) {
  if (LANG !== 'en') return whereText(f);
  const gu = f.gu ? (NAMES.gu[f.gu] || f.gu) : null;
  const dong = f.dong ? (NAMES.dong[f.dong] || f.dong) : null;
  return [dong, gu].filter(Boolean).join(', ');
}

// 종류별 그림 글자
function typeEmoji(f) {
  const ty = (f && f.type) || '';
  if (ty.includes('모노레일')) return '🚡';
  if (ty.includes('경사')) return '🚠';
  return '🛗';
}

// 상태별 표시. suspected(멈춤 의심)는 서버 상태가 아니라 '운행 중 + 주민 신고 2건 이상'일 때의 화면 표시.
// mark 는 지도 핀에 넣는 기호(언어와 상관없이 읽히게).
const STATUS = {
  running:     { get label() { return t('st.running'); },     cls: 'st-running',     mark: '✓',  color: '#17693a', rank: 3 },
  stopped:     { get label() { return t('st.stopped'); },     cls: 'st-stopped',     mark: '✕',  color: '#d81b54', rank: 0 },
  maintenance: { get label() { return t('st.maintenance'); }, cls: 'st-maintenance', mark: '🔧', color: '#ffa000', rank: 2 },
  suspected:   { get label() { return t('st.suspected'); },   cls: 'st-suspected',   mark: '?',  color: '#ffd600', rank: 1 },
};

// 화면에 보여 줄 상태 (의심 포함)
function effStatus(f) {
  if (f.suspected) return 'suspected';
  return STATUS[f.status] ? f.status : 'running';
}

// 요소 만들기. 글자는 항상 textContent 로 넣는다(입력값을 HTML로 해석하지 않음).
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = String(v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : String(v));
    }
  }
  return addKids(n, ...kids);
}

// 자식 붙이기. null·false 는 건너뛴다(조건부로 넣는 요소를 '&&' 로 쓸 수 있게).
function addKids(node, ...kids) {
  for (const kid of kids.flat()) {
    if (kid == null || kid === false || kid === '') continue;
    node.append(kid instanceof Node ? kid : String(kid));
  }
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function badge(statusKey, extraCls) {
  const s = STATUS[statusKey] || STATUS.running;
  return el('span', { class: 'badge ' + s.cls + (extraCls ? ' ' + extraCls : ''), text: s.label });
}

// 상태 색 고리가 있는 동그라미(종류 그림 글자). size: 'sm' | 'lg' | 없음
function avatar(f, eff, size) {
  return el('span', { class: 'ring ring-' + eff + (size ? ' ' + size : ''), 'aria-hidden': 'true' },
    el('span', { class: 'ring-in', text: typeEmoji(f) }));
}

// 영어 모드에서, 자료에 한국어로만 있는 글 옆에 붙이는 작은 안내
function koHint() {
  return LANG === 'en' ? el('p', { class: 'small ko-hint', text: t('hint.ko') }) : null;
}

// ── 서버 통신 ──
async function apiGet(path) {
  const r = await fetch(path, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function apiPost(path, body) {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// '연결이 끊겼습니다' 줄 보이기/숨기기
function setConn(ok) {
  const n = document.getElementById('conn');
  if (n) n.hidden = !!ok;
}

// 예시 자료를 쓰는 중이면 알려 준다
async function showSampleNotice() {
  try {
    const meta = await apiGet('/api/meta');
    const n = document.getElementById('sample-note');
    if (n) n.hidden = !meta.is_sample;
  } catch (e) { /* 다음 갱신 때 연결 끊김 줄이 뜬다 */ }
}

// ── 저장소 (사생활 보호 모드 등에서 막혀 있어도 죽지 않게) ──
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 무시 */ }
  },
};

// ── 표시 형식 ──
function fmtAgo(sec) {
  if (sec == null) return '';
  if (sec < 60) return t('ago.now');
  if (sec < 3600) return t('ago.min', { n: Math.floor(sec / 60) });
  if (sec < 86400) return t('ago.hour', { n: Math.floor(sec / 3600) });
  const days = Math.floor(sec / 86400);
  if (days === 1 && LANG === 'en') return t('ago.day.one');
  return t('ago.day', { n: days });
}

// 갱신 문구: 초기값(가정)과 공개 자료 기준은 '몇 분 전'이라고 하지 않는다.
function fmtUpdated(f) {
  if (f.updated_by === 'seed') return f.updated_demo ? t('upd.seedDemo') : t('upd.seedSrc');
  if (f.updated_ago_sec == null) return '';
  return t('upd.ago', { ago: fmtAgo(f.updated_ago_sec) });
}

// 화면에 보여 줄 메모. 가정으로 넣은 초기값의 메모는 갱신 문구와 같은 말이라 숨긴다.
// 메모는 저장된 글 그대로 보여 준다(번역하지 않음).
function noteText(f) {
  if (f.updated_by === 'seed' && f.updated_demo) return '';
  return f.status_note || '';
}

function fmtDist(m) {
  if (m == null || !isFinite(m)) return '';
  if (m < 1000) return Math.max(10, Math.round(m / 10) * 10) + (LANG === 'en' ? ' m' : 'm');
  return (m / 1000).toFixed(1) + (LANG === 'en' ? ' km' : 'km');
}

function fmtClock(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d)) return '';
  return d.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' });
}

function fmtDateTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d)) return '';
  const p = (x) => String(x).padStart(2, '0');
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function fmtDuration(minutes) {
  if (!minutes) return t('dur.zero');
  if (minutes < 1) return t('dur.under1');
  const m = Math.round(minutes);
  if (m < 60) return t('dur.min', { m });
  return t('dur.hm', { h: Math.floor(m / 60), m: m % 60 });
}

// 한국어 '구 동' (정렬에도 쓴다). 화면 표시는 facWhere 를 쓴다.
function whereText(f) {
  return [f.gu, f.dong].filter(Boolean).join(' ');
}

// ── 거리·걷는 시간 ──
function hasCoord(f) {
  return f && typeof f.lat === 'number' && typeof f.lng === 'number' && isFinite(f.lat) && isFinite(f.lng);
}

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = (d) => d * Math.PI / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// 직선거리 → 걷는 분: 0.8 m/s(어르신 보행 속도 가정) × 우회 계수 1.3. 경사는 반영하지 않는다.
const WALK_SPEED_MPS = 0.8;
const DETOUR_FACTOR = 1.3;
function walkMinutes(straightMeters) {
  return Math.max(1, Math.round((straightMeters * DETOUR_FACTOR) / WALK_SPEED_MPS / 60));
}

// http(s) 주소만 링크로 쓴다
function safeUrl(u) {
  return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null;
}

if (typeof document !== 'undefined') applyI18n();

// node --check 외에 간단한 단위 확인을 할 수 있게 내보낸다(브라우저에서는 무시됨).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { I18N, t, getLang, STATUS, effStatus, fmtAgo, fmtUpdated, noteText, fmtDist, fmtDuration, haversine, walkMinutes, safeUrl, hasCoord, whereText, facName, facWhere, typeName };
}
