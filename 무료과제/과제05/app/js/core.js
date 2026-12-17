// 날씨 패킷: 핵심 계산.
// 실제 조회(live.js)와 합성 재생(replay.js)이 모두 이 파일의 함수만 거친다.
// 화면(DOM)을 건드리지 않고, 시계도 직접 읽지 않는다 (시각은 인자로 받는다).

export const RECORD_TIMEZONE = 'Asia/Seoul';

// 공개 패키지 normalized-reading.schema.json 의 9개 필드 (추가 필드 금지)
export const NORMALIZED_KEYS = Object.freeze([
  'signal_id',
  'normalized_value',
  'unit',
  'source_name',
  'source_url',
  'source_time',
  'fetched_at',
  'record_timezone',
  'record_date',
]);

// 공개 패키지 reading-status.schema.json 의 오류 코드
export const ERROR_CODES = Object.freeze(['timeout', 'auth', 'rate_limit', 'offline', 'schema_error']);

const KST_PARTS = new Intl.DateTimeFormat('en', {
  timeZone: RECORD_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function toDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError(`날짜·시각으로 읽을 수 없습니다: ${value}`);
  return date;
}

function kstParts(value) {
  const out = {};
  for (const part of KST_PARTS.formatToParts(toDate(value))) out[part.type] = part.value;
  return out;
}

// 기록 날짜 키. 이 함수 한 곳에서만 만든다 (UTC 날짜나 보는 사람 PC 시간대를 쓰지 않는다).
export function kstDate(value) {
  const p = kstParts(value);
  return `${p.year}-${p.month}-${p.day}`;
}

// 저장·표시에 쓰는 시각 문자열: +09:00 이 붙은 RFC 3339
export function toKstIso(value) {
  const p = kstParts(value);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+09:00`;
}

// 사람이 읽는 표기: "2026-12-08 16:15 KST" (seconds=true 이면 초까지)
export function formatKst(value, { seconds = false } = {}) {
  const p = kstParts(value);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}${seconds ? `:${p.second}` : ''} KST`;
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// 정규화한 값 하나를 검사한다. 틀리면 TypeError 를 던진다.
export function validateReading(reading) {
  if (!reading || typeof reading !== 'object' || Array.isArray(reading)) {
    throw new TypeError('정규화 값이 객체가 아닙니다');
  }
  const keys = Object.keys(reading).sort();
  const expected = [...NORMALIZED_KEYS].sort();
  if (keys.length !== expected.length || keys.some((key, i) => key !== expected[i])) {
    throw new TypeError(`필드는 정확히 ${NORMALIZED_KEYS.join(', ')} 이어야 합니다`);
  }
  if (typeof reading.signal_id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(reading.signal_id) || reading.signal_id.length > 100) {
    throw new TypeError('signal_id 형식이 틀렸습니다');
  }
  if (typeof reading.normalized_value !== 'number' || !Number.isFinite(reading.normalized_value)) {
    throw new TypeError('normalized_value 가 유한한 숫자가 아닙니다');
  }
  if (typeof reading.unit !== 'string' || reading.unit.trim() === '' || reading.unit.length > 24) {
    throw new TypeError('unit 이 비었거나 너무 깁니다');
  }
  if (typeof reading.source_name !== 'string' || reading.source_name.trim() === '' || reading.source_name.length > 120) {
    throw new TypeError('source_name 이 비었거나 너무 깁니다');
  }
  let url;
  try {
    url = new URL(reading.source_url);
  } catch {
    throw new TypeError('source_url 이 절대 주소가 아닙니다');
  }
  if (url.protocol !== 'https:') throw new TypeError('source_url 은 https 여야 합니다');
  if (reading.source_time !== null) {
    if (typeof reading.source_time !== 'string') throw new TypeError('source_time 은 문자열이나 null 이어야 합니다');
    toDate(reading.source_time);
  }
  if (typeof reading.fetched_at !== 'string') throw new TypeError('fetched_at 이 문자열이 아닙니다');
  toDate(reading.fetched_at);
  if (reading.record_timezone !== RECORD_TIMEZONE) throw new TypeError('record_timezone 은 Asia/Seoul 이어야 합니다');
  if (typeof reading.record_date !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(reading.record_date)) {
    throw new TypeError('record_date 형식이 틀렸습니다');
  }
  if (reading.record_date !== kstDate(reading.fetched_at)) {
    throw new TypeError('record_date 가 fetched_at 의 Asia/Seoul 날짜와 다릅니다');
  }
  return true;
}

// 빈 평가 상태 (공개 패키지 참조 adapter 와 같은 모양)
export function emptyState() {
  return {
    daily_readings: [],
    current_reading: null,
    status: null,
    last_comparison: insufficient(),
    last_run: null,
    sequence: 0,
  };
}

function insufficient() {
  return { state: 'insufficient', direction: null, signed: null, magnitude: null, unit: null, previous_date: null, decimals: null };
}

export function recordIdFor(reading) {
  return `${reading.signal_id}-${reading.record_date}`;
}

function fractionDigits(n) {
  const match = String(n).match(/\.(\d+)$/);
  return match ? match[1].length : 0;
}

function roundTo(x, decimals) {
  const f = 10 ** decimals;
  const r = (Math.sign(x) * Math.round(Math.abs(x) * f)) / f;
  return Object.is(r, -0) ? 0 : r;
}

// 직전 기록 대비 변화. 규칙: 지금 값 − 직전 날짜 값, 두 값 중 긴 소수 자릿수로 반올림.
export function compareDaily(rows, row) {
  const previous = rows
    .filter((r) => r.signal_id === row.signal_id && r.record_date < row.record_date)
    .sort((a, b) => b.record_date.localeCompare(a.record_date))[0];
  if (!previous) return insufficient();
  if (previous.unit !== row.unit) {
    return { ...insufficient(), state: 'unit_mismatch', previous_date: previous.record_date };
  }
  const decimals = Math.max(fractionDigits(previous.normalized_value), fractionDigits(row.normalized_value));
  const signed = roundTo(row.normalized_value - previous.normalized_value, decimals);
  return {
    state: 'comparable',
    direction: signed > 0 ? 'increase' : signed < 0 ? 'decrease' : 'unchanged',
    signed,
    magnitude: Math.abs(signed),
    unit: row.unit,
    previous_date: previous.record_date,
    decimals,
  };
}

// 성공한 조회 하나를 반영한 새 상태를 돌려준다 (입력 상태는 바꾸지 않는다).
// 같은 signal_id + record_date 이면 같은 행을 갱신하고, 다음 날짜면 새 행을 만든다.
export function applySuccess(inputState, reading, meta = {}) {
  validateReading(reading);
  const state = clone(inputState);
  const index = state.daily_readings.findIndex(
    (r) => r.signal_id === reading.signal_id && r.record_date === reading.record_date,
  );
  const existing = index >= 0 ? state.daily_readings[index] : null;
  const row = {
    record_id: existing ? existing.record_id : recordIdFor(reading),
    signal_id: reading.signal_id,
    record_date: reading.record_date,
    normalized_value: reading.normalized_value,
    unit: reading.unit,
    first_fetched_at: existing ? existing.first_fetched_at : reading.fetched_at,
    last_fetched_at: reading.fetched_at,
    reading: clone(reading),
  };
  if (index >= 0) state.daily_readings[index] = row;
  else state.daily_readings.push(row);
  state.daily_readings.sort((a, b) => a.record_date.localeCompare(b.record_date));

  state.current_reading = clone(reading);
  state.status = { freshness: 'fresh', error_code: 'none' };
  state.last_comparison = compareDaily(state.daily_readings, row);
  state.sequence = (state.sequence || 0) + 1;
  state.last_run = {
    fixture_id: meta.fixture_id ?? null,
    attempted_at: meta.attempted_at ?? reading.fetched_at,
    outcome: 'success',
    error_code: 'none',
    http_status: meta.http_status ?? null,
    retry_after_seconds: null,
    detail: null,
  };
  return state;
}

// 실패한 조회 하나를 반영한 새 상태. 일별 기록과 마지막 정상값(current_reading)은 건드리지 않는다.
export function applyError(inputState, errorCode, meta = {}) {
  if (!ERROR_CODES.includes(errorCode)) throw new TypeError(`지원하지 않는 오류 코드: ${errorCode}`);
  const state = clone(inputState);
  state.status = { freshness: 'stale', error_code: errorCode };
  state.sequence = (state.sequence || 0) + 1;
  state.last_run = {
    fixture_id: meta.fixture_id ?? null,
    attempted_at: meta.attempted_at ?? null,
    outcome: 'error',
    error_code: errorCode,
    http_status: meta.http_status ?? null,
    retry_after_seconds: meta.retry_after_seconds ?? null,
    detail: meta.detail ?? null,
  };
  return state;
}

function parseRetryAfter(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// 전송 결과를 성공 또는 다섯 실패 유형 중 하나로 나눈다.
// transport: { mode: 'http' | 'timeout' | 'offline', status, headers, body, detail }
// toReading(body): 응답 본문을 정규화 값으로 바꾸는 함수 (틀리면 예외)
export function classifyOutcome(transport, toReading) {
  const fail = (error_code, extra = {}) => ({ kind: 'error', error_code, http_status: null, retry_after_seconds: null, detail: null, ...extra });
  if (transport.mode === 'timeout') return fail('timeout', { detail: transport.detail ?? null });
  if (transport.mode === 'offline') return fail('offline', { detail: transport.detail ?? null });
  const status = transport.status;
  const headers = transport.headers || {};
  if (status === 401 || status === 403) return fail('auth', { http_status: status });
  if (status === 429) {
    return fail('rate_limit', { http_status: status, retry_after_seconds: parseRetryAfter(headers['retry-after']) });
  }
  if (status >= 200 && status < 300) {
    try {
      const reading = toReading(transport.body);
      validateReading(reading);
      return { kind: 'success', reading, http_status: status };
    } catch (error) {
      return fail('schema_error', { http_status: status, detail: error.message });
    }
  }
  // 계약에 없는 상태 코드: 저장 코드는 schema_error, 화면 설명은 http_status 로 따로 보여 준다 (학생 결정, README 참고)
  return fail('schema_error', { http_status: status, detail: 'unexpected_http_status' });
}

// 분류 결과를 상태에 반영한다.
export function applyOutcome(state, outcome, meta = {}) {
  if (outcome.kind === 'success') return applySuccess(state, outcome.reading, { ...meta, http_status: outcome.http_status });
  return applyError(state, outcome.error_code, {
    ...meta,
    http_status: outcome.http_status,
    retry_after_seconds: outcome.retry_after_seconds,
    detail: outcome.detail,
  });
}
