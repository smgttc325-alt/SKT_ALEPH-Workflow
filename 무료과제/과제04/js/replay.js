// 날씨 패킷: 합성 재생 adapter (ALEPH T04 공개 fixture).
// fixture 의 transport 를 흉내 내는 가짜 fetch 를 live.js 의 fetchTransport 에 넣고,
// 실제 조회와 같은 core.classifyOutcome → core.applyOutcome 을 거친다.
// 실제 네트워크는 부르지 않고, 시계는 fixture 의 virtual_now 를 쓴다. 화면(DOM)은 건드리지 않는다.

import { classifyOutcome, applyOutcome, toKstIso } from './core.js';
import { fetchTransport } from './live.js';

export const PACKAGE_BASE = 'assets/t04-public/';
export const STATE_COLUMNS = Object.freeze(['freshness', 'error_code', 'row_count', 'stored_value', 'delta', 'record_date']);

// 공개 패키지를 받은 그대로 읽는다 (값을 고치거나 손으로 만든 데이터를 섞지 않는다).
export async function loadPackage(base = PACKAGE_BASE) {
  const get = async (path) => {
    const response = await fetch(base + path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  };
  const contract = await get('public-contract.json');
  const fc = contract.fixture_contract;
  const list = await Promise.all(fc.fixture_files.map(get));
  const fixtures = new Map(list.map((fixture) => [fixture.fixture_id, fixture]));
  const order = [...new Set([...fc.success_sequence, ...fc.failure_fixtures, ...fc.recovery_sequence])];
  for (const id of fixtures.keys()) if (!order.includes(id)) order.push(id);
  return { contract, fixtures, order, contexts: expectedContexts(fc) };
}

// 공개 재생 순서에서 각 fixture 앞에 와야 하는 fixture 목록 (기대값이 성립하는 순서)
function expectedContexts(fc) {
  const map = new Map();
  fc.success_sequence.forEach((id, i) => map.set(id, fc.success_sequence.slice(0, i)));
  for (const id of fc.failure_fixtures) map.set(id, [...fc.failure_baseline_sequence]);
  fc.recovery_sequence.forEach((id, i) => {
    if (!map.has(id)) map.set(id, fc.recovery_sequence.slice(0, i));
  });
  return map;
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError');
}

// fixture.transport 를 흉내 내는 fetch.
// http: delay_ms 뒤 status·headers·payload 로 응답. timeout: 제한시간이 지나도 응답하지 않음.
// offline: 연결 실패 (fetchTransport 에는 navigator.onLine === false 로도 알린다).
export function fakeFetchFor(fixture) {
  const t = fixture.transport;
  return (url, { signal } = {}) =>
    new Promise((resolve, reject) => {
      if (t.mode === 'offline') {
        reject(new TypeError('Failed to fetch (synthetic offline)'));
        return;
      }
      if (signal && signal.aborted) {
        reject(abortError());
        return;
      }
      let timer = null;
      const onAbort = () => {
        clearTimeout(timer);
        reject(abortError());
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (t.mode === 'timeout') {
          reject(abortError());
          return;
        }
        resolve(new Response(JSON.stringify(fixture.payload), { status: t.status, headers: t.headers }));
      }, t.delay_ms);
    });
}

// fixture 하나를 재생한다. 입력 상태는 바꾸지 않고 새 상태를 돌려준다.
export async function replayFixture(state, fixture) {
  const t = fixture.transport;
  const now = () => new Date(fixture.virtual_now); // 합성 시계
  const transport = await fetchTransport('https://fixtures.aleph.invalid/t04/demo-index', {
    deadlineMs: t.deadline_ms,
    fetchImpl: fakeFetchFor(fixture),
    isOnline: () => t.mode !== 'offline',
  });
  const attempted = now();
  // fixture payload 는 이미 normalized-reading 형식이다. 검사는 classifyOutcome 안의 validateReading 이 한다.
  const outcome = classifyOutcome(transport, (body) => body);
  const next = applyOutcome(state, outcome, { fixture_id: fixture.fixture_id, attempted_at: toKstIso(attempted) });
  return { state: next, outcome, transport };
}

// 상태표 한 줄에 쓰는 값 (열 이름은 fixture expected 와 같다)
export function snapshot(state) {
  const reading = state.current_reading;
  return {
    freshness: state.status ? state.status.freshness : null,
    error_code: state.status ? state.status.error_code : null,
    row_count: state.daily_readings.length,
    stored_value: reading ? reading.normalized_value : null,
    delta: state.last_comparison ? state.last_comparison.magnitude : null,
    record_date: reading ? reading.record_date : null,
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 재생 결과를 fixture expected 와 대조한다.
// recordIds: 이번 reset 이후 fixture_id → 그 fixture 가 만든·갱신한 행의 record_id
export function judge(fixture, before, after, recordIds) {
  const expected = fixture.expected;
  const snap = snapshot(after);
  const columns = STATE_COLUMNS.map((key) => {
    const has = Object.prototype.hasOwnProperty.call(expected, key);
    return { key, actual: snap[key], expected: has ? expected[key] : undefined, ok: has ? same(snap[key], expected[key]) : null };
  });
  const extra = [];

  if (expected.preserve_last_good) {
    if (after.status && after.status.freshness === 'stale') {
      extra.push({
        label: '마지막 정상값과 기존 행 보존',
        ok: same(before.current_reading, after.current_reading) && same(before.daily_readings, after.daily_readings),
      });
    } else {
      const newDate = after.current_reading ? after.current_reading.record_date : null;
      const others = (rows) => rows.filter((row) => row.record_date !== newDate);
      extra.push({ label: '다른 날짜의 기존 행 보존', ok: same(others(before.daily_readings), others(after.daily_readings)) });
    }
  }
  if (expected.same_record_id_as) {
    const prev = recordIds.get(expected.same_record_id_as);
    const row = after.daily_readings.find((r) => r.record_date === snap.record_date);
    extra.push({
      label: `${expected.same_record_id_as}와 같은 record ID`,
      ok: Boolean(prev && row && row.record_id === prev),
      note: row ? row.record_id : null,
    });
  }
  const retryHeader = fixture.transport.headers && fixture.transport.headers['retry-after'];
  if (retryHeader !== undefined) {
    const observed = after.last_run ? after.last_run.retry_after_seconds : null;
    extra.push({ label: `Retry-After 관측값 ${observed ?? 'null'}초`, ok: observed === Number(retryHeader) });
  }
  if (expected.record_date && expected.freshness === 'fresh') {
    const n = after.daily_readings.filter((r) => r.record_date === expected.record_date).length;
    extra.push({ label: `${expected.record_date} 행 ${n}건`, ok: n === 1 });
  }

  const pass = columns.every((c) => c.ok !== false) && extra.every((e) => e.ok);
  return { snap, columns, extra, pass };
}
