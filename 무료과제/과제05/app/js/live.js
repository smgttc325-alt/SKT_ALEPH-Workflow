// 날씨 패킷: 실제 공개 원천(Open-Meteo) 조회.
// 전송 결과를 core.classifyOutcome 이 읽는 모양으로 돌려주기만 하고, 판단은 core 가 한다.

import { kstDate, toKstIso, toDate } from './core.js';

export const LIVE_SOURCE = Object.freeze({
  signal_id: 'open-meteo.seoul-city-hall.temperature_2m',
  source_name: 'Open-Meteo',
  url: 'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=temperature_2m&timezone=Asia%2FSeoul',
  site: 'https://open-meteo.com/',
  license: 'CC BY 4.0',
  license_url: 'https://creativecommons.org/licenses/by/4.0/',
  place: '서울시청 좌표 (위도 37.5665, 경도 126.9780)',
  note: '기상 모델의 15분 간격 현재값이며 관측소 실측값이 아닙니다. 가장 가까운 격자점의 값입니다.',
  deadline_ms: 1500,
});

// 실제 네트워크 호출. 제한시간이 지나면 timeout, 연결이 안 되면 offline 으로 돌려준다.
export async function fetchTransport(url, { deadlineMs = LIVE_SOURCE.deadline_ms, fetchImpl = fetch, isOnline = () => navigator.onLine } = {}) {
  if (!isOnline()) return { mode: 'offline', status: null, headers: {}, body: null, bodyText: null, detail: 'navigator_offline' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, cache: 'no-store' });
    const bodyText = await response.text();
    let body;
    try {
      body = JSON.parse(bodyText);
    } catch {
      body = undefined;
    }
    return {
      mode: 'http',
      status: response.status,
      headers: { 'retry-after': response.headers.get('retry-after') },
      body,
      bodyText,
      detail: null,
    };
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return { mode: 'timeout', status: null, headers: {}, body: null, bodyText: null, detail: `deadline_${deadlineMs}ms` };
    }
    return { mode: 'offline', status: null, headers: {}, body: null, bodyText: null, detail: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

// "2026-12-08T16:15" + 32400초 → "2026-12-08T16:15:00+09:00"
function withOffset(localTime, offsetSeconds) {
  const sign = offsetSeconds < 0 ? '-' : '+';
  const abs = Math.abs(offsetSeconds);
  const hh = String(Math.floor(abs / 3600)).padStart(2, '0');
  const mm = String(Math.floor((abs % 3600) / 60)).padStart(2, '0');
  const withSeconds = localTime.length === 16 ? `${localTime}:00` : localTime;
  return `${withSeconds}${sign}${hh}:${mm}`;
}

// Open-Meteo 응답 → 정규화 값 9개 필드. 형식이 다르면 예외를 던진다 (→ schema_error).
export function openMeteoToReading(body, fetchedAt) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError('응답이 JSON 객체가 아닙니다');
  const current = body.current;
  const units = body.current_units;
  if (!current || typeof current.temperature_2m !== 'number' || !Number.isFinite(current.temperature_2m)) {
    throw new TypeError('current.temperature_2m 이 숫자가 아닙니다');
  }
  if (!units || typeof units.temperature_2m !== 'string' || units.temperature_2m.trim() === '') {
    throw new TypeError('current_units.temperature_2m 이 없습니다');
  }
  if (typeof current.time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(current.time)) {
    throw new TypeError('current.time 형식이 다릅니다');
  }
  if (!Number.isInteger(body.utc_offset_seconds)) throw new TypeError('utc_offset_seconds 가 없습니다');
  const fetched_at = toKstIso(fetchedAt);
  return {
    signal_id: LIVE_SOURCE.signal_id,
    normalized_value: current.temperature_2m,
    unit: units.temperature_2m,
    source_name: LIVE_SOURCE.source_name,
    source_url: LIVE_SOURCE.url,
    source_time: toKstIso(toDate(withOffset(current.time, body.utc_offset_seconds))),
    fetched_at,
    record_timezone: 'Asia/Seoul',
    record_date: kstDate(fetched_at),
  };
}
