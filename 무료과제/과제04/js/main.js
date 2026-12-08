// 날씨 패킷: 화면.
// ① 지금 값 (실제 조회) ② 일별 기록 (실제 · 보존) ③ 합성 재생 (카드 3)
// 화면은 상태를 그리기만 한다. 판단은 core.js, 조회는 live.js, 파일은 store.js.

import {
  emptyState,
  classifyOutcome,
  applyOutcome,
  applySuccess,
  compareDaily,
  validateReading,
  kstDate,
  toKstIso,
  formatKst,
  toDate,
} from './core.js';
import { LIVE_SOURCE, fetchTransport, openMeteoToReading } from './live.js';
import { loadStoreFile, toStoreFile, isLocalSaveAvailable, putFile } from './store.js';
import { describeFailure } from './messages.js';

const params = new URLSearchParams(location.search);
const SAVE_TEST = params.has('savetest');
const STORE_PATH = SAVE_TEST ? '.local/live-daily.test.json' : 'data/live-daily.json';
const RAW_DIR = SAVE_TEST ? '.local/raw' : 'evidence/raw';
const LAST_GOOD_KEY = 't04.lastGood';
const clock = { now: () => new Date() };

const app = {
  store: emptyState(), // 실제 일별 기록 (파일에서 읽음)
  storeError: null,
  live: emptyState(), // 지금 값: current_reading = 마지막 정상값, status = 이번 조회 결과
  liveBusy: false,
  canSave: false,
  saveBusy: false,
  confirmOverwrite: false,
  retryTimer: null,
};

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function announce(text) {
  $('status-msg').textContent = text;
}

// ── 마지막 정상값 (보는 사람 브라우저) ─────────────────────────────

function readLastGood() {
  try {
    const raw = localStorage.getItem(LAST_GOOD_KEY);
    if (!raw) return null;
    const reading = JSON.parse(raw);
    validateReading(reading);
    return reading;
  } catch {
    localStorage.removeItem(LAST_GOOD_KEY);
    return null;
  }
}

function writeLastGood(reading) {
  try {
    localStorage.setItem(LAST_GOOD_KEY, JSON.stringify(reading));
  } catch {
    /* 저장 공간이 막혀 있어도 화면은 계속 동작한다 */
  }
}

function newerReading(a, b) {
  if (!a) return b;
  if (!b) return a;
  return toDate(a.fetched_at) >= toDate(b.fetched_at) ? a : b;
}

// ── 실제 조회 ────────────────────────────────────────────────

async function runLive() {
  app.liveBusy = true;
  renderNow();
  const transport = await fetchTransport(LIVE_SOURCE.url, { deadlineMs: LIVE_SOURCE.deadline_ms });
  const attempted = clock.now();
  const outcome = classifyOutcome(transport, (body) => openMeteoToReading(body, attempted));
  app.live = applyOutcome(app.live, outcome, { attempted_at: toKstIso(attempted) });
  if (outcome.kind === 'success') writeLastGood(outcome.reading);
  app.liveBusy = false;
  renderNow();
  if (outcome.kind === 'success') {
    announce(`실제 조회 성공: ${outcome.reading.normalized_value} ${outcome.reading.unit} (${formatKst(outcome.reading.fetched_at, { seconds: true })})`);
  } else {
    const f = describeFailure(app.live.last_run, { deadline_ms: LIVE_SOURCE.deadline_ms });
    announce(`실제 조회 실패: ${f.title}. 마지막 정상값을 그대로 둡니다.`);
  }
  return { transport, outcome };
}

// ── ① 지금 값 ────────────────────────────────────────────────

function timeCell(iso, { seconds = false } = {}) {
  if (iso === null) return el('span', { class: 'muted', text: '출처 시각 없음 (응답에 시각이 없었습니다)' });
  return el('span', {}, formatKst(iso, { seconds }), ' ', el('code', { text: iso }));
}

function badge(status, busy) {
  if (busy) return el('span', { class: 'badge badge-wait', text: '조회 중' });
  if (!status) return el('span', { class: 'badge badge-wait', text: '아직 조회 전' });
  if (status.freshness === 'fresh') return el('span', { class: 'badge badge-fresh', text: '최신 (fresh)' });
  return el('span', { class: 'badge badge-stale', text: `오래된 값 (stale) · ${status.error_code}` });
}

function retryButton() {
  const run = app.live.last_run;
  let disabled = app.liveBusy;
  let label = app.live.status && app.live.status.freshness === 'stale' ? '다시 시도' : '다시 조회';
  if (run && run.error_code === 'rate_limit' && run.retry_after_seconds && run.attempted_at) {
    const readyAt = toDate(run.attempted_at).getTime() + run.retry_after_seconds * 1000;
    const left = Math.ceil((readyAt - clock.now().getTime()) / 1000);
    if (left > 0) {
      disabled = true;
      label = `다시 시도 (${left}초 뒤 가능)`;
    }
  }
  return el('button', { type: 'button', class: 'btn', disabled, onclick: () => runLive() }, label);
}

function renderNow() {
  const box = $('now-body');
  box.replaceChildren();
  const { current_reading: reading, status, last_run: run } = app.live;

  const head = el('div', { class: 'now-head' });
  if (reading) {
    head.append(
      el('div', { class: `now-value${status && status.freshness === 'stale' ? ' is-stale' : ''}` },
        el('span', { class: 'num', text: String(reading.normalized_value) }),
        el('span', { class: 'unit', text: reading.unit }),
      ),
    );
  } else {
    head.append(el('div', { class: 'now-value empty', text: app.liveBusy ? '조회 중…' : '아직 받은 값이 없습니다' }));
  }
  head.append(el('div', { class: 'now-side' }, badge(status, app.liveBusy), retryButton()));
  box.append(head);

  if (status && status.freshness === 'stale' && run) {
    const f = describeFailure(run, { deadline_ms: LIVE_SOURCE.deadline_ms });
    box.append(
      el('div', { class: 'failure', role: 'alert' },
        el('strong', { text: f.title }),
        el('p', { text: f.desc }),
        el('p', {}, el('b', { text: '할 일: ' }), f.action),
        el('p', { class: 'muted' },
          `실패 코드 ${run.error_code}`,
          run.http_status ? ` · HTTP ${run.http_status}` : '',
          run.attempted_at ? ` · 시도 ${formatKst(run.attempted_at, { seconds: true })}` : '',
        ),
        reading
          ? el('p', { class: 'stale-note' }, `위 값은 오래된 값입니다 · 마지막 정상 조회 ${formatKst(reading.fetched_at, { seconds: true })}`)
          : el('p', { class: 'stale-note', text: '아직 받은 정상값이 없어 보여 줄 값이 없습니다.' }),
      ),
    );
  } else if (!status && reading) {
    box.append(el('p', { class: 'muted', text: `조회 전이라 이전에 받은 값을 보여 줍니다 · 마지막 정상 조회 ${formatKst(reading.fetched_at, { seconds: true })}` }));
  }

  const dl = el('dl', { class: 'facts' });
  const row = (dt, dd) => dl.append(el('dt', { text: dt }), el('dd', {}, dd));
  row('출처', el('span', {}, el('a', { href: LIVE_SOURCE.site, target: '_blank', rel: 'noopener', text: LIVE_SOURCE.source_name }), ` · ${LIVE_SOURCE.place}`));
  row('값의 종류', LIVE_SOURCE.note);
  row('호출 주소', el('code', { class: 'wrap', text: LIVE_SOURCE.url }));
  row('출처 시각', reading ? timeCell(reading.source_time) : '-');
  row('조회 시각', reading ? timeCell(reading.fetched_at, { seconds: true }) : '-');
  row('기준 시간대', el('span', {}, 'Asia/Seoul (KST, UTC+09:00)', reading ? ` · 기록 날짜 ${reading.record_date}` : ''));
  box.append(dl);
}

// ── ② 일별 기록 ──────────────────────────────────────────────

function shortDate(date) {
  return `${date.slice(5, 7)}/${date.slice(8, 10)}`;
}

export function deltaText(cmp) {
  if (cmp.state === 'insufficient') return '비교할 기록 없음 (첫 기록)';
  if (cmp.state === 'unit_mismatch') return `단위가 달라 비교하지 않음 (직전 기록 ${shortDate(cmp.previous_date)})`;
  const sign = cmp.signed > 0 ? '+' : cmp.signed < 0 ? '-' : '';
  const word = cmp.direction === 'increase' ? '증가' : cmp.direction === 'decrease' ? '감소' : '변화 없음';
  return `직전 기록(${shortDate(cmp.previous_date)}) 대비 ${sign}${cmp.magnitude.toFixed(cmp.decimals)} ${cmp.unit} (${word})`;
}

function copyButton(value) {
  return el('button', {
    type: 'button',
    class: 'btn btn-small',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(value);
        announce(`복사했습니다: ${value}`);
      } catch {
        announce('복사하지 못했습니다. 값을 직접 선택해 복사해 주세요.');
      }
    },
  }, '복사');
}

function renderDaily() {
  const box = $('daily-body');
  box.replaceChildren();
  if (app.storeError) {
    box.append(el('p', { class: 'failure', role: 'alert', text: `일별 기록을 읽지 못했습니다: ${app.storeError}` }));
    return;
  }
  const rows = app.store.daily_readings;
  box.append(el('p', { class: 'muted' }, SAVE_TEST ? `시험 기록 ${rows.length}건 · .local/ 시험 저장 파일 (실제 기록 아님)` : `실제 기록 ${rows.length}건`));
  if (rows.length === 0) {
    box.append(el('p', { class: 'empty-note', text: '아직 기록이 없습니다.' }));
    return;
  }
  const table = el('table', { class: 'daily' },
    el('thead', {}, el('tr', {},
      el('th', { text: '기록 날짜 (KST)' }),
      el('th', { text: '값' }),
      el('th', { text: '출처 관측 시각' }),
      el('th', { text: '조회 시각' }),
      el('th', { text: '변화' }),
    )),
  );
  const tbody = el('tbody');
  for (const r of rows) {
    const cmp = compareDaily(rows, r);
    tbody.append(el('tr', { 'data-record-date': r.record_date },
      el('td', { text: r.record_date }),
      el('td', { class: 'num-cell', text: `${r.normalized_value} ${r.unit}` }),
      el('td', {}, timeCell(r.reading.source_time)),
      el('td', {}, timeCell(r.last_fetched_at, { seconds: true })),
      el('td', { 'data-signed': cmp.signed ?? '', 'data-unit': cmp.unit ?? '', text: deltaText(cmp) }),
    ));
  }
  table.append(tbody);
  box.append(table);

  const receipts = el('details', { class: 'receipts' }, el('summary', { text: '기록별 원천 값 (출처 URL · 관측 시각 · 정규화 값 · 단위)' }));
  for (const r of rows) {
    const fields = [
      ['실제 공개 원천 URL', r.reading.source_url],
      ['원천 관측 시각', r.reading.source_time ?? '(없음)'],
      ['정규화 값', String(r.normalized_value)],
      ['단위', r.unit],
    ];
    receipts.append(
      el('div', { class: 'receipt' },
        el('h4', { text: r.record_date }),
        el('dl', {}, fields.map(([k, v]) => [el('dt', { text: k }), el('dd', {}, el('code', { class: 'wrap', text: v }), ' ', copyButton(v))])),
      ),
    );
  }
  box.append(receipts);
}

// ── 로컬 전용: 실제 기록 저장 ─────────────────────────────────

async function saveToday() {
  if (app.saveBusy || app.liveBusy) return;
  const rows = app.store.daily_readings;
  const plannedDate = kstDate(clock.now());
  const existing = rows.find((r) => r.record_date === plannedDate);
  if (!existing && !SAVE_TEST && new Set(rows.map((r) => r.record_date)).size >= 2) {
    announce('실제 기록이 이미 2건이라 저장하지 않았습니다. 3건이 되면 "정확히 2건" 조건에 어긋납니다.');
    return;
  }
  if (existing && !app.confirmOverwrite) {
    app.confirmOverwrite = true;
    renderLocal();
    announce(`${plannedDate} 기록이 이미 있습니다. ALEPH에 이 날 기록을 남겼다면 덮어쓰지 마세요. 그래도 저장하려면 한 번 더 누르세요.`);
    return;
  }
  app.confirmOverwrite = false;
  app.saveBusy = true;
  renderLocal();
  try {
    const { transport, outcome } = await runLive();
    if (outcome.kind !== 'success') {
      announce('실제 조회가 실패해 아무것도 저장하지 않았습니다. 지금 값 영역의 실패 이유를 확인하세요.');
      return;
    }
    const reading = outcome.reading;
    if (reading.record_date !== plannedDate) {
      announce('조회하는 사이에 날짜가 바뀌어 저장하지 않았습니다. 다시 시도하세요.');
      return;
    }
    const next = applySuccess(app.store, reading, { attempted_at: reading.fetched_at });
    await putFile(`${RAW_DIR}/${reading.record_date}.json`, transport.bodyText);
    await putFile(STORE_PATH, `${JSON.stringify(toStoreFile(next), null, 2)}\n`);
    await loadStore();
    announce(`${reading.record_date} 기록을 저장했습니다: ${reading.normalized_value} ${reading.unit} → ${STORE_PATH}, 원본 응답 → ${RAW_DIR}/${reading.record_date}.json`);
  } catch (error) {
    announce(`저장하지 못했습니다: ${error.message}`);
  } finally {
    app.saveBusy = false;
    renderLocal();
  }
}

function renderLocal() {
  const box = $('local-panel');
  if (!app.canSave) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.replaceChildren(
    el('h2', { text: SAVE_TEST ? '로컬 전용 · 저장 경로 시험 (실제 기록 아님)' : '로컬 전용 · 오늘 실제 기록 저장' }),
    el('p', {}, '저장 위치: ', el('code', { text: STORE_PATH }), ' · 원본 응답: ', el('code', { text: `${RAW_DIR}/<날짜>.json` })),
    el('ul', {},
      el('li', { text: '누르면 실제로 한 번 조회하고, 성공했을 때만 저장합니다.' }),
      el('li', { text: '같은 날짜에 다시 저장하면 그 날 기록이 바뀝니다. ALEPH에 기록을 남긴 뒤에는 저장하지 마세요.' }),
      el('li', { text: '이 영역은 공개 사이트에는 나타나지 않습니다.' }),
    ),
    el('button', { type: 'button', class: `btn${app.confirmOverwrite ? ' btn-danger' : ''}`, disabled: app.saveBusy, onclick: saveToday },
      app.saveBusy ? '저장 중…' : app.confirmOverwrite ? '정말 덮어쓰기' : '실제 조회 후 오늘 기록 저장'),
  );
}

// ── 시작 ─────────────────────────────────────────────────────

async function loadStore() {
  try {
    const { file } = await loadStoreFile(STORE_PATH);
    app.store = { ...emptyState(), daily_readings: file.daily_readings };
    app.storeError = null;
  } catch (error) {
    app.store = emptyState();
    app.storeError = error.message;
  }
  renderDaily();
}

async function start() {
  await loadStore();
  const latestRow = app.store.daily_readings[app.store.daily_readings.length - 1];
  app.live.current_reading = newerReading(readLastGood(), latestRow ? latestRow.reading : null);
  renderNow();
  app.canSave = await isLocalSaveAvailable();
  renderLocal();
  setInterval(() => {
    const run = app.live.last_run;
    if (run && run.error_code === 'rate_limit') renderNow();
  }, 1000);
  await runLive();
}

start();
