// 보존 값(persist) 저장과 안전한 불러오기 (카드 4: T02-C23 ~ C25)
//
// 저장 형식: localStorage 키 하나에 버전 필드를 넣은 JSON
//   { "v": 1, "difficulty": "normal", "best": { "easy": 9240, "normal": 15680, "hard": 0 },
//     "options": { "hitSound": true, "reduceMotion": false } }
//
// 불러올 때는 절대 예외를 밖으로 내보내지 않는다. 결과는 항상 쓸 수 있는 값이다.
//   저장값 없음(처음 접속)  → 기본값 (state.js의 defaultPersist)
//   빈 저장값              → 기본값
//   JSON이 깨짐·형식이 다름 → 기본값
//   일부 항목만 잘못됨      → 올바른 항목은 살리고, 잘못된 항목만 기본값 (항목별 복구)
// 기본값으로 바꾼 경우에는 고친 값을 바로 다시 저장해서, 다음 접속부터는 정상 저장값으로 읽힌다.
//
// 검사하는 것
//   v          : 1이어야 한다 (다르면 형식을 알 수 없으므로 전체 기본값)
//   difficulty : CONFIG.difficultyOrder 안의 값
//   best.<난이도> : 0 이상의 정수, 그 난이도에서 낼 수 있는 최고 점수(노트 수 × Perfect 점수) 이하
//   options.hitSound, options.reduceMotion : true 또는 false
// 항목이 아예 없으면(예: 옵션이 생기기 전에 저장한 값) 손상으로 보지 않고 그 항목만 기본값을 쓴다.

import { CONFIG } from './config.js';
import { buildChart } from './chart.js';
import { defaultPersist } from './state.js';

export const SAVE_KEY = 'rhythm-yangseongso:save';
export const SAVE_VERSION = 1;

// 난이도별로 낼 수 있는 최고 점수 (범위 검사용). 채보는 고정 시드라 항상 같다.
let maxScores = null;
export function maxScoreOf(id) {
  if (!maxScores) {
    maxScores = {};
    for (const d of CONFIG.difficultyOrder) {
      maxScores[d] = buildChart(CONFIG.difficulties[d], CONFIG.song).length * CONFIG.score.perfect;
    }
  }
  return maxScores[id];
}

const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isValidScore = (id, x) => Number.isInteger(x) && x >= 0 && x <= maxScoreOf(id);

function readRaw() {
  try {
    return { ok: true, raw: localStorage.getItem(SAVE_KEY) };
  } catch {
    return { ok: false, raw: null }; // 저장소를 쓸 수 없는 환경 (차단, 일부 사생활 보호 모드)
  }
}

// 저장값을 읽어 검증한다.
// 돌려주는 값: { data, status, problems }
//   status : 'ok' 정상 | 'new' 저장값 없음 | 'empty' 빈 값 | 'corrupt' 전체 손상 | 'repaired' 일부 손상 | 'unavailable' 저장소 없음
//   problems : 기본값으로 바꾼 항목 설명 (화면·검사 도구에 보여 준다)
export function loadSave() {
  const data = defaultPersist();
  const { ok, raw } = readRaw();
  if (!ok) return { data, status: 'unavailable', problems: ['브라우저 저장소를 쓸 수 없음'] };
  if (raw === null) return { data, status: 'new', problems: [] };
  if (raw.trim() === '') return { data, status: 'empty', problems: ['저장값이 비어 있음'] };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { data, status: 'corrupt', problems: ['JSON 형식이 깨짐'] };
  }
  if (!isPlainObject(parsed)) return { data, status: 'corrupt', problems: ['저장값이 객체가 아님'] };
  if (parsed.v !== SAVE_VERSION) return { data, status: 'corrupt', problems: [`버전이 ${SAVE_VERSION}이 아님`] };

  const problems = [];

  if (CONFIG.difficultyOrder.includes(parsed.difficulty)) data.difficulty = parsed.difficulty;
  else problems.push('마지막 난이도');

  if (isPlainObject(parsed.best)) {
    for (const id of CONFIG.difficultyOrder) {
      const value = parsed.best[id];
      if (value === undefined) continue; // 아직 기록 없음: 기본값 0 (손상 아님)
      if (isValidScore(id, value)) data.best[id] = value;
      else problems.push(`${CONFIG.difficulties[id].label} 최고 점수`);
    }
  } else if (parsed.best !== undefined) {
    problems.push('최고 점수 전체');
  }

  const OPTION_LABEL = { hitSound: '타격음 옵션', reduceMotion: '움직임 줄이기 옵션' };
  if (isPlainObject(parsed.options)) {
    for (const key of Object.keys(OPTION_LABEL)) {
      const value = parsed.options[key];
      if (value === undefined) continue;
      if (typeof value === 'boolean') data.options[key] = value;
      else problems.push(OPTION_LABEL[key]);
    }
  } else if (parsed.options !== undefined) {
    problems.push('옵션 전체');
  }

  return { data, status: problems.length ? 'repaired' : 'ok', problems };
}

// persist를 저장한다. 실패해도 게임은 계속된다(이번 접속 동안 메모리에는 남아 있음). 성공 여부를 돌려준다.
export function writeSave(persist) {
  const payload = {
    v: SAVE_VERSION,
    difficulty: persist.difficulty,
    best: { ...persist.best },
    options: { ...persist.options },
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

// ── 검사 도구용 (카드 4 테스트: 정상 · 빈 값 · 손상 값을 일부러 만든다) ──

export function readSaveText() {
  const { ok, raw } = readRaw();
  if (!ok) return '(저장소를 쓸 수 없음)';
  if (raw === null) return '(저장값 없음)';
  if (raw === '') return '(빈 문자열)';
  return raw;
}

export function writeSaveText(text) {
  try {
    if (text === null) localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, text);
    return true;
  } catch {
    return false;
  }
}
