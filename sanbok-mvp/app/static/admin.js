'use strict';
/* 관리 화면: 시설별 현황표 + 기록(최신순) + 시연 초기화 */

const POLL_MS = 5000;
const EVENT_LIMIT = 200;
const ACTOR_LABEL = { staff: 'actor.staff', resident: 'actor.resident', seed: 'actor.seed' };   // 글귀 키

const $ = (id) => document.getElementById(id);

let facilities = [];
let filterSig = '';

function kpi(label, value) {
  return el('div', { class: 'kpi' }, el('b', { text: value }), el('span', { class: 'small', text: label }));
}

function renderKpis() {
  const n = { stopped: 0, suspected: 0, maintenance: 0, running: 0 };
  let stops = 0, minutes = 0, reports = 0;
  for (const f of facilities) {
    n[effStatus(f)]++;
    stops += f.stats.stop_count;
    minutes += f.stats.total_stopped_minutes;
    reports += f.reports_60m;
  }
  const box = $('kpis');
  clear(box);
  box.append(
    kpi(t('kpi.fac'), t('u.place', { n: facilities.length })),
    kpi(t('kpi.stopped'), t('u.place', { n: n.stopped })),
    kpi(t('kpi.suspected'), t('u.place', { n: n.suspected })),
    kpi(t('kpi.maintenance'), t('u.place', { n: n.maintenance })),
    kpi(t('kpi.stops'), t('u.times', { n: stops })),
    kpi(t('kpi.stopTime'), fmtDuration(minutes)),
    kpi(t('kpi.reports'), t('u.cases', { n: reports })));
}

// 초기 입력 표시: 가정으로 넣은 값인지, 공개 자료에서 옮긴 값인지
function seedTag(actor, demo) {
  if (actor !== 'seed') return demo ? el('span', { class: 'tag demo', text: t('tag.demo') }) : null;
  return demo
    ? el('span', { class: 'tag seed', text: t('tag.seed') })
    : el('span', { class: 'tag src', text: t('tag.src') });
}

function renderFacilities() {
  const body = $('fac-rows');
  clear(body);
  const rows = facilities.slice().sort((a, b) =>
    STATUS[effStatus(a)].rank - STATUS[effStatus(b)].rank || a.name.localeCompare(b.name, 'ko'));
  for (const f of rows) {
    const eff = effStatus(f);
    const ko = facNameKo(f);
    body.append(el('tr', { class: f.updated_by === 'seed' ? 'seed' : null },
      el('td', null, el('div', { class: 'name', text: facName(f) }), ko && el('div', { class: 'name-ko', text: ko })),
      el('td', { text: facWhere(f) }),
      el('td', null, badge(eff, 'sm'), seedTag(f.updated_by, f.updated_demo)),
      el('td', { class: 'num', text: t('u.times', { n: f.stats.stop_count }) }),
      el('td', { class: 'num', text: fmtDuration(f.stats.total_stopped_minutes) }),
      el('td', { class: 'nowrap', text: fmtDateTime(f.changed_at) }),
      el('td', { class: 'num', text: t('u.cases', { n: f.reports_60m }) })));
  }
  if (!rows.length) body.append(el('tr', null, el('td', { colspan: 7, text: t('admin.noFac') })));
}

function renderFilter() {
  const sig = JSON.stringify(facilities.map((f) => [f.id, f.name]));
  if (sig === filterSig) return;        // 고른 값이 풀리지 않게, 목록이 바뀔 때만 다시 만든다
  filterSig = sig;
  const sel = $('filter');
  const keep = sel.value;
  clear(sel);
  sel.append(el('option', { value: '', text: t('admin.all') }));
  for (const f of facilities) sel.append(el('option', { value: f.id, text: facName(f) }));
  sel.value = facilities.some((f) => f.id === keep) ? keep : '';
}

function renderEvents(events) {
  const body = $('event-rows');
  clear(body);
  for (const e of events) {
    const isReport = e.kind === 'report';
    body.append(el('tr', { class: e.actor === 'seed' ? 'seed' : null },
      el('td', { class: 'nowrap', text: fmtDateTime(e.ts) }),
      el('td', { text: facNameById(e.facility_id, e.facility_name) }),
      el('td', { class: 'nowrap', text: isReport ? t('kind.report') : t('kind.status') }),
      el('td', null, isReport ? t('ev.stopped') : (STATUS[e.status] ? badge(e.status, 'sm') : (e.status || ''))),
      el('td', { text: isReport ? '' : (e.note || '') }),       // 메모는 글자로만, 저장된 그대로 넣는다
      el('td', null, ACTOR_LABEL[e.actor] ? t(ACTOR_LABEL[e.actor]) : e.actor, seedTag(e.actor, e.demo))));
  }
  if (!events.length) body.append(el('tr', null, el('td', { colspan: 6, text: t('admin.noEvents') })));
}

async function refresh() {
  try {
    const data = await apiGet('/api/facilities');
    facilities = Array.isArray(data) ? data : (data && data.facilities) || [];
    renderFilter();
    const fid = $('filter').value;
    const events = await apiGet('/api/events?limit=' + EVENT_LIMIT + (fid ? '&facility_id=' + encodeURIComponent(fid) : ''));
    setConn(true);
    renderKpis();
    renderFacilities();
    renderEvents(events);
  } catch (e) {
    setConn(false);
  }
}

async function resetDemo() {
  if (!window.confirm(t('admin.confirm'))) return;
  const msg = $('reset-msg');
  try {
    const r = await apiPost('/api/demo/reset', {});
    msg.textContent = t('admin.resetDone', { deleted: r.deleted, seeded: r.seeded });
  } catch (e) {
    msg.textContent = t('admin.resetFail');
    setConn(false);
  }
  await refresh();
}

async function loop() {
  await refresh();
  setTimeout(loop, POLL_MS);
}

function start() {
  $('filter').addEventListener('change', refresh);
  $('btn-reset').addEventListener('click', resetDemo);
  $('log-hint').hidden = LANG !== 'en';      // 메모 칸은 저장된 글(한국어) 그대로
  showSampleNotice();
  loop();
}

if (typeof document !== 'undefined') start();
