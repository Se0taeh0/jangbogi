'use strict';
/* 안내원 화면: 맡은 승강기를 고르고(기기에 기억), 큰 버튼 한 번으로 상태를 바꾼다. */

const POLL_MS = 5000;
const KEY_FACILITY = 'sanbok.staff.facility';
const BUTTON_LABEL = { running: 'btn.running', stopped: 'btn.stopped', maintenance: 'btn.maintenance' };   // 글귀 키

const $ = (id) => document.getElementById(id);

let facilities = [];
let selId = store.get(KEY_FACILITY, null);
let saving = false;
let pickerSig = '';

const current = () => facilities.find((f) => f.id === selId) || null;

function renderPicker() {
  const sig = JSON.stringify(facilities.map((f) => [f.id, f.name, effStatus(f)]));
  if (sig === pickerSig) return;       // 누르는 도중에 다시 그리지 않게
  pickerSig = sig;
  const box = $('picker-list');
  clear(box);
  if (!facilities.length) { box.append(el('p', { text: t('sum.none') })); return; }
  const sorted = facilities.slice().sort((a, b) =>
    (whereText(a) + a.name).localeCompare(whereText(b) + b.name, 'ko'));
  for (const f of sorted) {
    const ko = facNameKo(f);
    box.append(el('button', { type: 'button', 'data-fid': f.id, onclick: () => choose(f.id) },
      el('span', { class: 'name', text: facName(f) }),
      ko && el('span', { class: 'name-ko', text: ko }),
      el('span', { class: 'where', text: facWhere(f) })));
  }
}

function renderPanel() {
  const f = current();
  if (!f) return;
  const eff = effStatus(f);
  $('fac-name').textContent = facName(f);
  $('fac-name-ko').textContent = facNameKo(f);
  $('fac-name-ko').hidden = !facNameKo(f);
  $('fac-where').textContent = [facWhere(f), typeName(f.type)].filter(Boolean).join(' · ');
  const b = $('cur-badge');
  b.className = 'badge ' + STATUS[eff].cls;
  b.textContent = STATUS[eff].label;
  $('cur-ago').textContent = fmtUpdated(f);
  $('cur-note').textContent = noteText(f) ? t('staff.memo', { t: noteText(f) }) : '';
  $('note-hint').hidden = !(LANG === 'en' && noteText(f));
  const rep = $('reports');
  rep.textContent = t('staff.reports', { n: f.reports_60m })
    + (f.suspected ? t('staff.check') : '');
  rep.classList.toggle('alert', !!f.suspected);
  for (const btn of document.querySelectorAll('.big-buttons button')) {
    const on = btn.dataset.status === f.status;
    btn.classList.toggle('current', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.disabled = saving;
  }
}

function render() {
  const f = current();
  $('picker').hidden = !!f;
  $('panel').hidden = !f;
  if (f) renderPanel();
  else renderPicker();
}

function choose(id) {
  selId = id;
  store.set(KEY_FACILITY, id);
  $('saved').hidden = true;
  $('note').value = '';
  render();
  window.scrollTo(0, 0);
}

async function save(status) {
  const f = current();
  if (!f || saving) return;
  saving = true;
  renderPanel();
  const saved = $('saved');
  const note = $('note').value.trim();
  try {
    const res = await apiPost('/api/status', { facility_id: f.id, status, note: note || null });
    setConn(true);
    $('note').value = '';
    saved.classList.remove('err');
    // 무엇이 언제 저장됐는지 그대로 보여 준다
    saved.textContent = t('staff.saved', { label: t(BUTTON_LABEL[status]), time: fmtClock(res.event.ts) })
      + (note ? t('staff.savedNote', { t: note }) : '');
    if (navigator.vibrate) { try { navigator.vibrate(80); } catch (e) { /* 무시 */ } }
  } catch (e) {
    saved.classList.add('err');
    saved.textContent = t('staff.saveFail');
    setConn(false);
  }
  saved.hidden = false;
  saving = false;
  await refresh();
}

async function refresh() {
  try {
    const data = await apiGet('/api/facilities');
    facilities = Array.isArray(data) ? data : (data && data.facilities) || [];
    setConn(true);
  } catch (e) {
    setConn(false);
    return;
  }
  render();
}

async function loop() {
  await refresh();
  setTimeout(loop, POLL_MS);
}

function start() {
  for (const btn of document.querySelectorAll('.big-buttons button')) {
    btn.addEventListener('click', () => save(btn.dataset.status));
  }
  $('btn-change').addEventListener('click', () => {
    selId = null;
    store.set(KEY_FACILITY, null);
    pickerSig = '';
    render();
    window.scrollTo(0, 0);
  });
  showSampleNotice();
  loop();
}

if (typeof document !== 'undefined') start();
