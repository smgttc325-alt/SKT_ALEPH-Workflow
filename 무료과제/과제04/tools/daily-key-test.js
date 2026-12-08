// 날씨 패킷: 카드 4 합성 시계(mock clock) 검사.
// 실제 저장(main.js saveToday)과 같은 경로를 시계만 바꿔 실행한다:
//   live.fetchTransport(가짜 fetch) → core.classifyOutcome(openMeteoToReading(body, 합성 시각)) → core.applyOutcome
// 날짜 키는 openMeteoToReading 안에서 core.kstDate 가 만든다. 네트워크와 파일에는 아무것도 쓰지 않는다.

import { emptyState, classifyOutcome, applyOutcome, compareDaily, kstDate, toKstIso, formatKst } from '../js/core.js';
import { fetchTransport, openMeteoToReading, LIVE_SOURCE } from '../js/live.js';
import { el, deltaText } from '../js/ui.js';

// 검사용 합성 값 (실제 관측값이 아님)
const SAME_DAY_AND_NEXT = [
  { label: '같은 KST 날짜 1회차', now: '2026-08-24T00:00:00Z', value: 21.3, expect: { before: 0, after: 1, action: '새 행', record_date: '2026-08-24' } },
  { label: '같은 KST 날짜 2회차', now: '2026-08-24T09:00:00Z', value: 24.8, expect: { before: 1, after: 1, action: '같은 행 갱신', record_date: '2026-08-24' } },
  { label: '같은 KST 날짜 3회차 (자정 1초 전)', now: '2026-08-24T14:59:59Z', value: 22.1, expect: { before: 1, after: 1, action: '같은 행 갱신', record_date: '2026-08-24' } },
  { label: '다음 KST 날짜 1회 (자정)', now: '2026-08-24T15:00:00Z', value: 21.7, expect: { before: 1, after: 2, action: '새 행', record_date: '2026-08-25' } },
];

const REVERSED = [
  { label: '다음 날짜를 먼저', now: '2026-08-24T15:00:00Z', value: 21.7, expect: { before: 0, after: 1, action: '새 행', record_date: '2026-08-25' } },
  { label: '앞 날짜를 나중에', now: '2026-08-24T00:00:00Z', value: 21.3, expect: { before: 1, after: 2, action: '새 행', record_date: '2026-08-24' } },
];

const BOUNDARY = [
  { now: '2026-08-24T14:59:59Z', kst: '2026-08-24' },
  { now: '2026-08-24T14:59:59.999Z', kst: '2026-08-24' },
  { now: '2026-08-24T15:00:00Z', kst: '2026-08-25' },
  { now: '2026-08-25T14:59:59Z', kst: '2026-08-25' },
  { now: '2026-12-31T15:00:00Z', kst: '2027-01-01' },
];

// Open-Meteo 응답과 같은 모양의 합성 본문. current.time 은 합성 시각을 15분 단위로 내린 KST 현지 시각.
function syntheticBody(now, value) {
  const floored = new Date(Math.floor(now.getTime() / 900000) * 900000);
  return {
    latitude: 37.55,
    longitude: 127.0,
    utc_offset_seconds: 32400,
    timezone: 'Asia/Seoul',
    timezone_abbreviation: 'GMT+9',
    current_units: { time: 'iso8601', interval: 'seconds', temperature_2m: '°C' },
    current: { time: toKstIso(floored).slice(0, 16), interval: 900, temperature_2m: value },
  };
}

function fakeFetch(body) {
  return async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

// 실제 저장과 같은 경로로 한 번 "성공 조회"를 실행한다. 시계만 합성 시각이다.
async function runOnce(state, step) {
  const clock = { now: () => new Date(step.now) };
  const transport = await fetchTransport(LIVE_SOURCE.url, {
    deadlineMs: LIVE_SOURCE.deadline_ms,
    fetchImpl: fakeFetch(syntheticBody(clock.now(), step.value)),
    isOnline: () => true,
  });
  const attempted = clock.now();
  const outcome = classifyOutcome(transport, (body) => openMeteoToReading(body, attempted));
  if (outcome.kind !== 'success') throw new Error(`성공해야 할 조회가 ${outcome.error_code} 로 분류됨: ${outcome.detail}`);
  const next = applyOutcome(state, outcome, { attempted_at: toKstIso(attempted) });
  return { next, reading: outcome.reading };
}

async function runScenario(steps) {
  let state = emptyState();
  const results = [];
  const idByDate = new Map();
  for (const step of steps) {
    const before = state.daily_readings.length;
    const hadDate = state.daily_readings.some((r) => r.record_date === kstDate(step.now));
    const prevRow = state.daily_readings.find((r) => r.record_date === kstDate(step.now)) || null;
    const { next, reading } = await runOnce(state, step);
    state = next;
    const row = state.daily_readings.find((r) => r.record_date === reading.record_date);
    const action = hadDate ? '같은 행 갱신' : '새 행';
    const checks = [
      ['행 수 (실행 전)', before, step.expect.before],
      ['행 수 (실행 후)', state.daily_readings.length, step.expect.after],
      ['처리', action, step.expect.action],
      ['record_date', reading.record_date, step.expect.record_date],
      ['저장된 값', row.normalized_value, step.value],
      ['last_fetched_at', row.last_fetched_at, toKstIso(step.now)],
    ];
    if (prevRow) {
      checks.push(['record_id 유지', row.record_id, prevRow.record_id]);
      checks.push(['first_fetched_at 유지', row.first_fetched_at, prevRow.first_fetched_at]);
    } else {
      checks.push(['record_id', row.record_id, `${LIVE_SOURCE.signal_id}-${step.expect.record_date}`]);
      checks.push(['first_fetched_at', row.first_fetched_at, toKstIso(step.now)]);
    }
    if (!idByDate.has(row.record_date)) idByDate.set(row.record_date, row.record_id);
    const sorted = state.daily_readings.map((r) => r.record_date).join(',') === [...state.daily_readings.map((r) => r.record_date)].sort().join(',');
    checks.push(['날짜순 정렬', sorted, true]);
    results.push({
      step,
      before,
      after: state.daily_readings.length,
      action,
      reading,
      row: JSON.parse(JSON.stringify(row)),
      checks: checks.map(([name, actual, expected]) => ({ name, actual, expected, ok: actual === expected })),
    });
  }
  return { state, results };
}

// ── 화면 ──────────────────────────────────────────────────────

const fmt = (v) => (v === null || v === undefined ? 'null' : String(v));

function verdict(ok) {
  return el('span', { class: `verdict ${ok ? 'pass' : 'fail'}`, text: ok ? 'PASS' : 'FAIL' });
}

function scenarioTable(results) {
  return el('div', { class: 'table-scroll' }, el('table', { class: 'state-table' },
    el('thead', {}, el('tr', {},
      ['#', '실행', '합성 시계 (UTC)', 'KST', 'record_date', '실행 전 행', '실행 후 행', '처리', 'record_id', 'first_fetched_at', 'last_fetched_at', '값', '확인', '판정'].map((t) => el('th', { text: t })),
    )),
    el('tbody', {}, results.map((r, i) => {
      const ok = r.checks.every((c) => c.ok);
      return el('tr', { 'data-step': String(i + 1), 'data-pass': String(ok), 'data-rows-before': String(r.before), 'data-rows-after': String(r.after) },
        el('td', { text: String(i + 1) }),
        el('td', { text: r.step.label }),
        el('td', {}, el('code', { text: r.step.now })),
        el('td', { text: formatKst(r.step.now, { seconds: true }) }),
        el('td', { text: r.reading.record_date }),
        el('td', { class: 'num-cell', text: String(r.before) }),
        el('td', { class: 'num-cell', text: String(r.after) }),
        el('td', { text: r.action }),
        el('td', {}, el('code', { text: r.row.record_id })),
        el('td', {}, el('code', { text: r.row.first_fetched_at })),
        el('td', {}, el('code', { text: r.row.last_fetched_at })),
        el('td', { class: 'num-cell', text: `${r.row.normalized_value} ${r.row.unit}` }),
        el('td', { class: 'extra' }, r.checks.map((c) => el('div', { class: c.ok ? '' : 'exp-bad' }, `${c.ok ? '✓' : '✗'} ${c.name}: ${fmt(c.actual)}`, c.ok ? '' : ` (기대 ${fmt(c.expected)})`))),
        el('td', {}, verdict(ok)),
      );
    })),
  ));
}

function finalRows(state) {
  const rows = state.daily_readings;
  return el('div', { class: 'table-scroll' }, el('table', { class: 'daily' },
    el('thead', {}, el('tr', {}, ['record_id', 'record_date', '값', 'first_fetched_at', 'last_fetched_at', '원천 관측 시각 (합성)', '변화'].map((t) => el('th', { text: t })))),
    el('tbody', {}, rows.map((r) => el('tr', { 'data-record-date': r.record_date },
      el('td', {}, el('code', { text: r.record_id })),
      el('td', { text: r.record_date }),
      el('td', { class: 'num-cell', text: `${r.normalized_value} ${r.unit}` }),
      el('td', {}, el('code', { text: r.first_fetched_at })),
      el('td', {}, el('code', { text: r.last_fetched_at })),
      el('td', {}, el('code', { text: r.reading.source_time })),
      el('td', { text: deltaText(compareDaily(rows, r)) }),
    ))),
  ));
}

function boundaryTable() {
  const rows = BOUNDARY.map((b) => {
    const kst = kstDate(b.now);
    const utc = new Date(b.now).toISOString().slice(0, 10);
    // 대조용: 시간대 설정과 무관하게 UTC 에 9시간을 더해 계산한 날짜 (한국은 일광절약시간이 없음)
    const plus9 = new Date(Date.parse(b.now) + 9 * 3600 * 1000).toISOString().slice(0, 10);
    return { ...b, got: kst, utc, plus9, ok: kst === b.kst && plus9 === b.kst };
  });
  return {
    ok: rows.every((r) => r.ok),
    node: el('div', { class: 'table-scroll' }, el('table', { class: 'state-table' },
      el('thead', {}, el('tr', {}, ['합성 시계 (UTC)', 'KST 시각', 'core.kstDate()', '기대', 'UTC+9 직접 계산 (대조용)', 'UTC 날짜 (쓰지 않는 값, 비교용)', '판정'].map((t) => el('th', { text: t })))),
      el('tbody', {}, rows.map((r) => el('tr', { 'data-boundary': r.now, 'data-pass': String(r.ok) },
        el('td', {}, el('code', { text: r.now })),
        el('td', { text: formatKst(r.now, { seconds: true }) }),
        el('td', {}, el('b', { text: r.got })),
        el('td', { text: r.kst }),
        el('td', { text: r.plus9 }),
        el('td', { class: r.utc !== r.got ? 'muted' : '', text: r.utc + (r.utc !== r.got ? ' ← KST 날짜와 다름' : '') }),
        el('td', {}, verdict(r.ok)),
      ))),
    )),
  };
}

async function main() {
  const out = document.getElementById('result');
  const msg = document.getElementById('status-msg');
  out.replaceChildren(el('p', { class: 'muted', text: '실행 중…' }));
  try {
    const a = await runScenario(SAME_DAY_AND_NEXT);
    const b = await runScenario(REVERSED);
    const boundary = boundaryTable();
    const passA = a.results.every((r) => r.checks.every((c) => c.ok));
    const passB = b.results.every((r) => r.checks.every((c) => c.ok)) && b.state.daily_readings.map((r) => r.record_date).join(',') === '2026-08-24,2026-08-25';
    const all = passA && passB && boundary.ok;
    const rowsLine = a.results.map((r) => `${r.before}→${r.after}`).join(', ');
    out.replaceChildren(
      el('p', { class: 'summary-line', 'data-all-pass': String(all) }, verdict(all), ` 같은 날짜 3회 → 행 ${a.results[2].after}건, 다음 날짜 1회 → 행 ${a.results[3].after}건 (실행 전→후: ${rowsLine}) · 자정 경계 ${boundary.ok ? '통과' : '실패'} · 순서를 바꿔도 날짜순 ${passB ? '유지' : '실패'}`),
      el('h2', { text: '① 같은 KST 날짜 3회, 다음 날짜 1회' }),
      el('p', { class: 'muted', text: 'CLAUDE.md 카드 4의 시각 그대로: 2026-08-24 09:00 / 18:00 / 23:59:59 KST에 세 번, 2026-08-25 00:00 KST에 한 번. 빈 상태에서 시작한다.' }),
      scenarioTable(a.results),
      el('h3', { text: '실행 뒤 합성 일별 행' }),
      finalRows(a.state),
      el('h2', { text: '② 자정 경계' }),
      el('p', { class: 'muted', text: '날짜 키는 core.kstDate() 한 곳에서 Intl.DateTimeFormat(timeZone: Asia/Seoul)으로 만든다. UTC 날짜(toISOString)나 보는 사람 PC 시간대를 쓰지 않는다.' }),
      boundary.node,
      el('h2', { text: '③ 다음 날짜를 먼저 실행해도 날짜순' }),
      scenarioTable(b.results),
      finalRows(b.state),
    );
    msg.textContent = `카드 4 합성 시계 검사: ${all ? 'PASS' : 'FAIL'} · 같은 날짜 3회 뒤 행 ${a.results[2].after}건, 다음 날짜 1회 뒤 행 ${a.results[3].after}건`;
  } catch (error) {
    out.replaceChildren(el('p', { class: 'failure', role: 'alert', text: `검사를 실행하지 못했습니다: ${error.message}` }));
    msg.textContent = `카드 4 합성 시계 검사 오류: ${error.message}`;
  }
  document.getElementById('viewer-tz').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || '(알 수 없음)';
}

document.getElementById('rerun').addEventListener('click', main);
main();
