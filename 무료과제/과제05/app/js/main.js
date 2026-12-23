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
import { el, announce, timeCell, badge, valueHead, failureBox, retryReadyAt, deltaText } from './ui.js';
import { mountReplay } from './replay-panel.js';

const params = new URLSearchParams(location.search);
const SAVE_TEST = params.has('savetest');
const STORE_PATH = SAVE_TEST ? '.local/live-daily.test.json' : 'data/live-daily.json';
// ?records=<경로>: 실제 기록 파일 대신 읽을 합성 시험 파일. index.html 기준 상대 경로만 받는다.
const RECORDS = params.get('records');
const SYNTHETIC = RECORDS !== null;
const RECORDS_OK = SYNTHETIC && RECORDS !== '' && !/^([a-z][a-z0-9+.-]*:|[\\/])/i.test(RECORDS);
const READ_PATH = SYNTHETIC ? RECORDS : STORE_PATH;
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

function retryButton() {
  let disabled = app.liveBusy;
  let label = app.live.status && app.live.status.freshness === 'stale' ? '다시 시도' : '다시 조회';
  const readyAt = retryReadyAt(app.live.last_run);
  if (readyAt) {
    const left = Math.ceil((readyAt.getTime() - clock.now().getTime()) / 1000);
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

  box.append(el('div', { class: 'now-head' },
    valueHead(reading, status, app.liveBusy ? '조회 중…' : '아직 받은 값이 없습니다'),
    el('div', { class: 'now-side' }, badge(status, app.liveBusy), retryButton()),
  ));

  if (status && status.freshness === 'stale' && run) {
    box.append(failureBox(run, reading, { deadline_ms: LIVE_SOURCE.deadline_ms }));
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
  box.append(el('p', { class: 'muted' }, SYNTHETIC ? `합성 시험 기록 ${rows.length}건 · 실제 기록 아님` : SAVE_TEST ? `시험 기록 ${rows.length}건 · .local/ 시험 저장 파일 (실제 기록 아님)` : `실제 기록 ${rows.length}건`));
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
  box.append(el('div', { class: 'table-scroll' }, table));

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

// ── 기록 내보내기 ────────────────────────────────────────────

function csvUnit(unit) {
  const text = String(unit);
  return /[,"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function isValidCalendarDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(2000, month - 1, day));
  d.setUTCFullYear(year, month - 1, day);
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function renderExport() {
  const box = $('export-body');
  box.replaceChildren();
  if (app.storeError) return;
  const q = new URLSearchParams(location.search);
  const from = q.get('from') || '';
  const to = q.get('to') || '';

  const fromInput = el('input', { type: 'text', id: 'export-from', name: 'from', value: from, placeholder: 'YYYY-MM-DD' });
  const toInput = el('input', { type: 'text', id: 'export-to', name: 'to', value: to, placeholder: 'YYYY-MM-DD' });
  box.append(
    el('form', {
      class: 'control-row',
      onsubmit: (event) => {
        event.preventDefault();
        const next = new URLSearchParams(location.search);
        const nextFrom = fromInput.value.trim();
        const nextTo = toInput.value.trim();
        if (nextFrom) next.set('from', nextFrom);
        else next.delete('from');
        if (nextTo) next.set('to', nextTo);
        else next.delete('to');
        const query = next.toString();
        history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}`);
        renderExport();
      },
    },
      el('label', { for: 'export-from' }, '시작일 ', fromInput),
      el('label', { for: 'export-to' }, '종료일 ', toInput),
      el('button', { type: 'submit', class: 'btn btn-small' }, '기간 적용'),
    ),
  );

  if ((from && !isValidCalendarDate(from)) || (to && !isValidCalendarDate(to))) {
    box.append(el('p', { class: 'empty-note', text: '날짜 형식이 올바르지 않습니다.' }));
    return;
  }
  if (from && to && from > to) {
    box.append(el('p', { class: 'empty-note', text: '시작일이 종료일보다 늦습니다.' }));
    return;
  }

  // 파일 안의 순서와 상관없이 날짜가 이른 것부터 내보낸다. 원래 배열은 바꾸지 않는다.
  const allRows = [...app.store.daily_readings].sort((x, y) => (x.record_date < y.record_date ? -1 : x.record_date > y.record_date ? 1 : 0));
  if (allRows.length === 0) {
    box.append(el('p', { class: 'empty-note', text: '내보낼 기록이 없습니다.' }));
    return;
  }
  const rows = allRows.filter((r) => (!from || r.record_date >= from) && (!to || r.record_date <= to));
  if (rows.length === 0) {
    box.append(el('p', { class: 'empty-note', text: '선택한 기간에 기록이 없습니다.' }));
    return;
  }
  const lines = ['record_date,value,unit,change'];
  rows.forEach((r, i) => {
    // change: 바로 윗줄 대비 변화. 소수 1자리, 늘면 +, 줄면 -, 같으면 0.0. 첫 줄이거나 윗줄과 단위가 다르면 비운다.
    let change = '';
    if (i > 0 && r.unit === rows[i - 1].unit) {
      const diff = Number((r.normalized_value - rows[i - 1].normalized_value).toFixed(1));
      change = diff > 0 ? `+${diff.toFixed(1)}` : diff < 0 ? diff.toFixed(1) : '0.0';
    }
    lines.push(`${r.record_date},${r.normalized_value},${csvUnit(r.unit)},${change}`);
  });
  const csv = `${lines.join('\n')}\n`;
  box.append(
    el('p', {}, `내보낼 기록 ${rows.length}건 `, el('button', {
      type: 'button',
      class: 'btn btn-small',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(csv);
          announce(`CSV ${rows.length}건을 복사했습니다.`);
        } catch {
          announce('복사하지 못했습니다. CSV 글을 직접 선택해 복사해 주세요.');
        }
      },
    }, 'CSV 복사')),
    el('pre', { id: 'export-csv', class: 'wrap', text: csv }),
  );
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
    if (SYNTHETIC && !RECORDS_OK) throw new Error('records 에는 index.html 기준 상대 경로만 쓸 수 있습니다');
    const { file } = await loadStoreFile(READ_PATH);
    app.store = { ...emptyState(), daily_readings: file.daily_readings };
    app.storeError = null;
  } catch (error) {
    app.store = emptyState();
    app.storeError = error.message;
  }
  renderDaily();
  renderExport();
}

async function start() {
  mountReplay($('replay-body'));
  if (SYNTHETIC) {
    for (const id of ['daily-tag', 'export-tag']) {
      $(id).className = 'tag tag-synthetic';
      $(id).textContent = '합성 시험 데이터 · 실제 기록 아님';
    }
  }
  await loadStore();
  // 합성 시험 기록은 지금 값에 쓰지 않는다.
  const latestRow = SYNTHETIC ? null : app.store.daily_readings[app.store.daily_readings.length - 1];
  app.live.current_reading = newerReading(readLastGood(), latestRow ? latestRow.reading : null);
  renderNow();
  // 합성 시험 파일을 읽은 화면에서는 저장하지 않는다 (실제 기록 파일을 바꾸지 않는다).
  app.canSave = !SYNTHETIC && await isLocalSaveAvailable();
  renderLocal();
  setInterval(() => {
    const run = app.live.last_run;
    if (run && run.error_code === 'rate_limit') renderNow();
  }, 1000);
  await runLive();
}

start();
