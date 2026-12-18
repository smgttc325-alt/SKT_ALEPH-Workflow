// 날씨 패킷: 실제 일별 기록 파일 읽기·쓰기.
// 공개 사이트에서는 읽기만 한다. 쓰기는 로컬 개발 서버(tools/dev_server.py)가 있을 때만 된다.

import { validateReading, RECORD_TIMEZONE } from './core.js';
import { LIVE_SOURCE } from './live.js';

export const STORE_SCHEMA_VERSION = 1;

export function emptyStoreFile() {
  return {
    schema_version: STORE_SCHEMA_VERSION,
    app: '날씨 패킷',
    signal_id: LIVE_SOURCE.signal_id,
    record_timezone: RECORD_TIMEZONE,
    daily_readings: [],
  };
}

// 파일 내용을 검사한다. 틀리면 이유를 담아 예외를 던진다.
// 형식 오류는 TypeError, 파일을 받지 못한 경우는 Error 로 구분한다.
export function validateStoreFile(file) {
  if (!file || typeof file !== 'object' || Array.isArray(file)) throw new TypeError('기록 파일이 객체가 아닙니다');
  if (file.schema_version !== STORE_SCHEMA_VERSION) throw new TypeError(`schema_version 이 ${STORE_SCHEMA_VERSION} 이 아닙니다`);
  if (!Array.isArray(file.daily_readings)) throw new TypeError('daily_readings 가 배열이 아닙니다');
  const dates = new Set();
  file.daily_readings.forEach((row, i) => {
    const where = `${i + 1}번째 기록`;
    if (!row || typeof row !== 'object') throw new TypeError(`${where}이 객체가 아닙니다`);
    try {
      validateReading(row.reading);
    } catch (error) {
      throw new TypeError(`${where}: ${error.message}`);
    }
    const r = row.reading;
    if (row.record_date !== r.record_date || row.normalized_value !== r.normalized_value || row.unit !== r.unit || row.signal_id !== r.signal_id) {
      throw new TypeError(`${where}: 행 값과 reading 값이 다릅니다`);
    }
    if (dates.has(row.record_date)) throw new TypeError(`${where}: ${row.record_date} 기록이 두 번 있습니다`);
    dates.add(row.record_date);
  });
  return true;
}

// 평가 상태(core) → 파일에 남길 부분만
export function toStoreFile(state) {
  return { ...emptyStoreFile(), daily_readings: state.daily_readings };
}

export async function loadStoreFile(path) {
  const response = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (response.status === 404) return { file: emptyStoreFile(), missing: true };
  if (!response.ok) throw new Error(`기록 파일을 읽지 못했습니다 (HTTP ${response.status})`);
  let file;
  try {
    file = JSON.parse(await response.text());
  } catch {
    throw new TypeError('기록 파일이 JSON 으로 읽히지 않습니다');
  }
  validateStoreFile(file);
  return { file, missing: false };
}

function isLocalHost() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

export async function isLocalSaveAvailable() {
  if (!isLocalHost()) return false;
  try {
    const response = await fetch('/__local', { cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

export async function putFile(path, text) {
  const response = await fetch(`/__save/${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: text,
  });
  if (!response.ok) throw new Error(`${path} 저장 실패 (HTTP ${response.status})`);
}
