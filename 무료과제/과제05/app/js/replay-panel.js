// 날씨 패킷: ③ 합성 재생 영역.
// 합성 평가 상태는 이 파일의 메모리에만 있다. 실제 일별 기록(data/live-daily.json)과
// 보는 사람의 마지막 정상값(localStorage t04.lastGood)에는 읽지도 쓰지도 않는다.

import { emptyState, compareDaily, formatKst, toDate } from './core.js';
import { loadPackage, replayFixture, judge, snapshot, STATE_COLUMNS } from './replay.js';
import { el, announce, timeCell, badge, valueHead, failureBox, retryReadyAt, deltaText } from './ui.js';

const rp = {
  root: null,
  pkg: null,
  loadError: null,
  state: emptyState(), // 합성 평가 상태
  played: [], // reset 이후 재생한 fixture_id
  recordIds: new Map(), // reset 이후 fixture_id → record_id
  lastFixture: null,
  log: [], // 상태표 (화면 기록일 뿐 상태가 아니다)
  step: 0,
  busy: false,
};

const RETRY_FIXTURE = 'T04-RECOVER-D2';

function fmt(value) {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  return String(value);
}

function sameList(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

// ── 상태 바꾸기 ───────────────────────────────────────────────

function clearLog() {
  rp.log = [];
  rp.step = 0;
}

function reset(group) {
  rp.state = emptyState();
  rp.played = [];
  rp.recordIds = new Map();
  rp.lastFixture = null;
  rp.step += 1;
  rp.log.push({ step: rp.step, group, kind: 'reset', snap: snapshot(rp.state) });
  render();
}

async function play(id, group) {
  const fixture = rp.pkg.fixtures.get(id);
  const before = rp.state;
  const context = [...rp.played];
  const { state, outcome } = await replayFixture(before, fixture);
  rp.state = state;
  rp.played.push(id);
  rp.lastFixture = fixture;
  if (outcome.kind === 'success') {
    const row = state.daily_readings.find((r) => r.record_date === outcome.reading.record_date);
    if (row) rp.recordIds.set(id, row.record_id);
  }
  const verdict = judge(fixture, before, state, rp.recordIds);
  const expectedContext = rp.pkg.contexts.get(id) || [];
  rp.step += 1;
  const entry = {
    step: rp.step,
    group,
    kind: 'fixture',
    fixture_id: id,
    virtual_now: fixture.virtual_now,
    ...verdict,
    contextOk: sameList(context, expectedContext),
    expectedContext,
  };
  rp.log.push(entry);
  render();
  return entry;
}

function stepMessage(entry) {
  const s = entry.snap;
  return `합성 재생 ${entry.fixture_id}: ${s.freshness} / ${s.error_code} · 행 ${s.row_count} · 저장값 ${fmt(s.stored_value)} · 변화 ${fmt(s.delta)} → ${entry.pass ? 'PASS' : 'FAIL'}`;
}

async function guarded(task) {
  if (rp.busy || !rp.pkg) return;
  rp.busy = true;
  render();
  try {
    await task();
  } catch (error) {
    announce(`합성 재생 중 오류: ${error.message}`);
  } finally {
    rp.busy = false;
    render();
  }
}

const actions = {
  reset: () =>
    guarded(async () => {
      reset('reset');
      announce('합성 평가 상태를 비웠습니다 (실제 일별 기록은 그대로입니다).');
    }),
  fixture: (id) =>
    guarded(async () => {
      const entry = await play(id, '개별 재생');
      announce(stepMessage(entry));
    }),
  retry: () =>
    guarded(async () => {
      const last = rp.log[rp.log.length - 1];
      const group = last && last.group === '오류 뒤 회복' ? '오류 뒤 회복 · 다시 시도' : '다시 시도';
      const entry = await play(RETRY_FIXTURE, group);
      announce(`다시 시도 → ${stepMessage(entry)}`);
    }),
  success: () =>
    guarded(async () => {
      const fc = rp.pkg.contract.fixture_contract;
      clearLog();
      reset('정상·일별 저장');
      let last;
      for (const id of fc.success_sequence) last = await play(id, '정상·일별 저장');
      announce(`정상·일별 저장 재생 끝: ${stepMessage(last)}`);
    }),
  failures: () =>
    guarded(async () => {
      const fc = rp.pkg.contract.fixture_contract;
      clearLog();
      const results = [];
      for (const failId of fc.failure_fixtures) {
        const group = `각 실패 · ${failId}`;
        reset(group);
        for (const id of fc.failure_baseline_sequence) await play(id, group);
        results.push(await play(failId, group));
      }
      const passed = results.filter((r) => r.pass).length;
      announce(`각 실패 재생 끝: 실패 ${results.length}종 중 ${passed}종 PASS. 화면에는 마지막(${results[results.length - 1].fixture_id}) 상태가 남아 있습니다.`);
    }),
  recovery: () =>
    guarded(async () => {
      const fc = rp.pkg.contract.fixture_contract;
      clearLog();
      reset('오류 뒤 회복');
      const seq = fc.recovery_sequence;
      let last;
      for (const id of seq.slice(0, -1)) last = await play(id, '오류 뒤 회복');
      announce(`오류 뒤 회복: ${stepMessage(last)}. 이제 "다시 시도"를 누르면 ${seq[seq.length - 1]} 응답을 재생합니다.`);
    }),
  clearLog: () => {
    if (rp.busy) return;
    clearLog();
    render();
  },
};

// ── 그리기 ────────────────────────────────────────────────────

function button(label, onclick, { kind = 'btn', data } = {}) {
  return el('button', { type: 'button', class: kind, disabled: rp.busy || !rp.pkg, onclick, 'data-action': data }, label);
}

function controls() {
  const fixtures = rp.pkg ? rp.pkg.order.map((id) => rp.pkg.fixtures.get(id)) : [];
  return el('div', { class: 'replay-controls' },
    el('div', { class: 'control-row' },
      el('span', { class: 'control-label', text: '재생 순서' }),
      button('정상·일별 저장', actions.success, { data: 'seq-success' }),
      button('각 실패 (5종)', actions.failures, { data: 'seq-failures' }),
      button('오류 뒤 회복', actions.recovery, { data: 'seq-recovery' }),
      button('reset', actions.reset, { kind: 'btn btn-ghost', data: 'reset' }),
    ),
    el('ul', { class: 'seq-notes muted' },
      el('li', {}, el('b', { text: '정상·일별 저장' }), ': reset → D1-A → D1-B → D2'),
      el('li', {}, el('b', { text: '각 실패' }), ': 실패마다 reset → D1-A → D1-B → 실패 fixture 하나 (TIMEOUT · AUTH-401 · RATE-429 · OFFLINE · SCHEMA-BREAK)'),
      el('li', {}, el('b', { text: '오류 뒤 회복' }), ': reset → D1-A → D1-B → TIMEOUT 까지 재생하고 멈춥니다. 그다음 "다시 시도"를 누르면 RECOVER-D2 응답을 재생합니다.'),
      el('li', {}, el('b', { text: 'reset' }), ': 합성 평가 상태만 비웁니다. fixture 버튼은 지금 상태 위에 하나를 재생합니다.'),
    ),
    el('div', { class: 'control-row' },
      el('span', { class: 'control-label', text: 'fixture 하나씩' }),
      fixtures.map((f) => button(f.fixture_id, () => actions.fixture(f.fixture_id), {
        kind: 'btn btn-ghost btn-fixture',
        data: f.fixture_id,
      })),
    ),
  );
}

function retryControl() {
  const recover = rp.pkg && rp.pkg.fixtures.get(RETRY_FIXTURE);
  let disabled = rp.busy || !recover;
  let note = null;
  const readyAt = retryReadyAt(rp.state.last_run);
  if (readyAt && recover) {
    // Retry-After 는 합성 시계로 판단한다: 다음 응답(RECOVER-D2)의 가상 시각이 그 뒤인지 본다.
    const ok = toDate(recover.virtual_now) >= readyAt;
    note = el('span', { class: 'muted' }, `Retry-After 끝: ${formatKst(readyAt, { seconds: true })} (가상 시계) · `, ok ? '다음 시도 시각이 그 뒤라 시도할 수 있음' : '아직 기다려야 함');
    if (!ok) disabled = true;
  }
  return el('span', { class: 'retry-wrap' },
    el('button', { type: 'button', class: 'btn', disabled, onclick: actions.retry, 'data-action': 'retry' }, '다시 시도'),
    el('span', { class: 'muted', text: `합성 재생에서는 ${RETRY_FIXTURE} 응답을 받습니다` }),
    note,
  );
}

function stateCard() {
  const { current_reading: reading, status, last_run: run } = rp.state;
  const card = el('div', { class: 'synthetic-card' });
  card.append(el('div', { class: 'now-head' },
    valueHead(reading, status, rp.busy ? '재생 중…' : '아직 받은 값이 없습니다'),
    el('div', { class: 'now-side' }, badge(status, rp.busy), status && status.freshness === 'stale' ? retryControl() : null),
  ));
  card.append(el('p', { class: 'state-fields' },
    el('span', {}, 'freshness ', el('code', { 'data-field': 'freshness', text: fmt(status ? status.freshness : null) })),
    el('span', {}, 'error_code ', el('code', { 'data-field': 'error_code', text: fmt(status ? status.error_code : null) })),
    el('span', {}, '행 ', el('code', { 'data-field': 'row_count', text: String(rp.state.daily_readings.length) })),
  ));
  if (status && status.freshness === 'stale' && run) {
    card.append(failureBox(run, reading, { deadline_ms: rp.lastFixture ? rp.lastFixture.transport.deadline_ms : 1500 }));
  }
  const dl = el('dl', { class: 'facts' });
  const row = (dt, dd) => dl.append(el('dt', { text: dt }), el('dd', {}, dd));
  row('출처', reading ? `${reading.source_name} (합성)` : '-');
  row('출처 주소', reading ? el('code', { class: 'wrap', text: reading.source_url }) : '-');
  row('출처 시각', reading ? timeCell(reading.source_time) : '-');
  row('조회 시각', reading ? timeCell(reading.fetched_at, { seconds: true }) : '-');
  row('기준 시간대', el('span', {}, 'Asia/Seoul (KST, UTC+09:00)', reading ? ` · 기록 날짜 ${reading.record_date}` : ''));
  row('가상 시계', rp.lastFixture ? el('span', {}, `${rp.lastFixture.fixture_id} · `, timeCell(rp.lastFixture.virtual_now, { seconds: true })) : '-');
  card.append(dl);

  const rows = rp.state.daily_readings;
  card.append(el('h4', { class: 'sub-head', text: `합성 일별 행 ${rows.length}건` }));
  if (rows.length) {
    card.append(el('div', { class: 'table-scroll' }, el('table', { class: 'daily' },
      el('thead', {}, el('tr', {},
        el('th', { text: 'record_id' }),
        el('th', { text: '기록 날짜' }),
        el('th', { text: '값' }),
        el('th', { text: '처음 · 마지막 조회' }),
        el('th', { text: '변화' }),
      )),
      el('tbody', {}, rows.map((r) => {
        const cmp = compareDaily(rows, r);
        return el('tr', { 'data-record-date': r.record_date },
          el('td', {}, el('code', { text: r.record_id })),
          el('td', { text: r.record_date }),
          el('td', { class: 'num-cell', text: `${r.normalized_value} ${r.unit}` }),
          el('td', {}, timeCell(r.first_fetched_at), el('br'), timeCell(r.last_fetched_at)),
          el('td', { text: deltaText(cmp) }),
        );
      })),
    )));
  }
  return card;
}

function cell(column) {
  const td = el('td', { 'data-col': column.key, class: column.ok === false ? 'cell-bad' : null },
    el('span', { class: 'actual', text: fmt(column.actual) }));
  if (column.expected !== undefined) {
    td.append(el('span', { class: `exp${column.ok ? '' : ' exp-bad'}`, text: `기대 ${fmt(column.expected)}` }));
  } else {
    td.append(el('span', { class: 'exp', text: '기대 —' }));
  }
  return td;
}

function stateTable() {
  const wrap = el('div', { class: 'state-table-wrap' });
  const judged = rp.log.filter((e) => e.kind === 'fixture');
  const passed = judged.filter((e) => e.pass).length;
  wrap.append(el('div', { class: 'table-head' },
    el('h4', { class: 'sub-head', text: '상태표' }),
    el('span', { class: 'muted', 'data-summary': `${passed}/${judged.length}` }, judged.length ? `fixture ${judged.length}회 재생 · PASS ${passed} · FAIL ${judged.length - passed}` : '아직 재생하지 않았습니다'),
    rp.log.length ? el('button', { type: 'button', class: 'btn btn-small', disabled: rp.busy, onclick: actions.clearLog }, '표 비우기') : null,
  ));
  if (!rp.log.length) return wrap;
  const table = el('table', { class: 'state-table' },
    el('thead', {}, el('tr', {},
      el('th', { text: '#' }),
      el('th', { text: '순서' }),
      el('th', { text: '단계' }),
      STATE_COLUMNS.map((key) => el('th', { text: key })),
      el('th', { text: '추가 확인' }),
      el('th', { text: '판정' }),
    )),
  );
  const tbody = el('tbody');
  for (const e of rp.log) {
    if (e.kind === 'reset') {
      tbody.append(el('tr', { class: 'row-reset' },
        el('td', { text: String(e.step) }),
        el('td', { text: e.group }),
        el('td', {}, el('b', { text: 'reset' })),
        STATE_COLUMNS.map((key) => el('td', { 'data-col': key, text: fmt(e.snap[key]) })),
        el('td', { class: 'muted', text: '합성 평가 상태만 비움' }),
        el('td', { text: '' }),
      ));
      continue;
    }
    tbody.append(el('tr', { 'data-fixture-id': e.fixture_id, 'data-pass': String(e.pass) },
      el('td', { text: String(e.step) }),
      el('td', { text: e.group }),
      el('td', {}, el('b', { text: e.fixture_id }), el('br'), el('span', { class: 'muted', text: `가상 ${formatKst(e.virtual_now)}` })),
      e.columns.map(cell),
      el('td', { class: 'extra' },
        e.extra.map((x) => el('div', { class: x.ok ? '' : 'exp-bad' }, `${x.ok ? '✓' : '✗'} ${x.label}`, x.note ? [' ', el('code', { text: x.note })] : null)),
        e.contextOk ? null : el('div', { class: 'muted' }, `공개 순서와 다름: 기대값은 ${['reset', ...e.expectedContext.map((id) => id.replace(/^T04-/, ''))].join(' → ')} 뒤 기준`),
      ),
      el('td', {}, el('span', { class: `verdict ${e.pass ? 'pass' : 'fail'}`, text: e.pass ? 'PASS' : 'FAIL' })),
    ));
  }
  table.append(tbody);
  wrap.append(table);
  return wrap;
}

function render() {
  const box = rp.root;
  if (!box) return;
  box.replaceChildren();
  box.append(
    el('p', { class: 'muted' },
      'ALEPH 공개 합성 fixture를 받은 그대로 읽어, 실제 조회와 같은 판단 함수(core.js)로 재생합니다. ',
      '날짜(2026-08-24·25)는 fixture의 가상 시계이고, 실제 네트워크는 부르지 않습니다. ',
      '이 상태는 이 탭의 메모리에만 있고 위의 실제 일별 기록과 섞이지 않습니다.'),
  );
  if (rp.loadError) {
    box.append(el('p', { class: 'failure', role: 'alert', text: `공개 패키지를 읽지 못했습니다: ${rp.loadError}` }));
    return;
  }
  if (!rp.pkg) {
    box.append(el('p', { class: 'muted', text: '공개 패키지를 읽는 중…' }));
    return;
  }
  const c = rp.pkg.contract;
  box.append(el('p', { class: 'muted pkg-line' },
    '패키지 ', el('code', { text: c.package_id }), ` · 계약 ${c.contract_version} · fixture 계약 ${c.fixture_contract.version} · fixture ${rp.pkg.fixtures.size}개 · `,
    el('a', { href: 'assets/t04-public/README.md', text: '패키지 README' }), ' · ',
    el('a', { href: 'evidence/package-hash.md', text: '해시 대조 기록' })));
  box.append(controls(), stateCard(), stateTable());
}

export async function mountReplay(root) {
  rp.root = root;
  render();
  try {
    rp.pkg = await loadPackage();
  } catch (error) {
    rp.loadError = error.message;
  }
  render();
}
