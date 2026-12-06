// 플레이 기록 (카드 3: T02-C18 ~ C21)
//
// 검사 모드(로컬 실행 또는 주소에 ?debug)에서만 켜진다. 판이 끝날 때마다 한 줄씩 쌓고 CSV로 내보낸다.
// 플레이는 학생이 직접 한다. 이 모듈은 결과를 적기만 하고 게임 진행에는 손대지 않는다.
//
// 설정 묶음: 그 판에 쓰인 난이도 관련 CONFIG 값 전체로 "설정 지문"을 만든다.
// 값이 하나라도 다르면 지문이 달라지고 새 묶음(A, B, ...)이 된다. 그래서 변경 전후 기록이
// 섞이지 않고, 두 묶음의 설정 요약을 나란히 보면 무엇이 바뀌었는지 확인할 수 있다. (T02-C20)
//
// 저장: 게임 저장(카드 4)과 섞이지 않도록 검사용 키를 따로 쓴다. 새로고침이나 브라우저를 닫아도 남는다.
// 읽을 때는 형식을 검사하고, 깨져 있으면 빈 기록으로 시작한다.

import { CONFIG } from './config.js';
import { sectionLabelAt } from './song.js';

const STORE_KEY = 'rhythm-yangseongso:playlog';
const STORE_VERSION = 1;
const MAX_ROWS = 500;
const BATCH_TARGET = 10; // 묶음마다 모을 판 수

let rows = [];

// ───────────────────────── 저장·불러오기 ─────────────────────────

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!data || data.v !== STORE_VERSION || !Array.isArray(data.rows)) return [];
    return data.rows.filter((r) => r && typeof r === 'object' && typeof r.fp === 'string' && typeof r.result === 'string').slice(-MAX_ROWS);
  } catch {
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: STORE_VERSION, rows }));
  } catch {
    /* 저장 공간이 없거나 막힘: 이번 접속 동안은 메모리에 남아 있다 */
  }
}

// ───────────────────────── 설정 지문 ─────────────────────────

// 판 결과에 영향을 주는 값 전체 (난이도 하나 기준)
function settingsOf(difficultyId) {
  return {
    judge: CONFIG.judge,
    score: CONFIG.score,
    hp: CONFIG.hp,
    song: CONFIG.song,
    chartMinSameLaneSteps: CONFIG.chartMinSameLaneSteps,
    difficulty: difficultyId,
    diff: CONFIG.difficulties[difficultyId],
  };
}

// 짧은 해시 (FNV-1a 32비트)
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function fingerprintOf(difficultyId) {
  return hash(JSON.stringify(settingsOf(difficultyId)));
}

// 사람이 읽는 설정 요약: 카드 3에서 바꿀 후보 값들을 모두 보여 준다
export function summaryOf(difficultyId) {
  const d = CONFIG.difficulties[difficultyId];
  const ms = (s) => Math.round(s * 1000);
  const j = CONFIG.judge;
  return [
    d.label,
    `Miss HP −${d.missDamage}%`,
    `낙하 ${d.approachSec}초`,
    `판정 ${ms(j.perfect)}/${ms(j.great)}/${ms(j.good)}ms`,
    `회복 ${d.regenCombo}콤보부터 +${CONFIG.hp.regenPerHit}%`,
  ].join(' · ');
}

// 지문 → 묶음 이름 (처음 나온 순서대로 A, B, C ...)
function batchNames() {
  const names = new Map();
  for (const r of rows) {
    if (!names.has(r.fp)) names.set(r.fp, String.fromCharCode(65 + (names.size % 26)));
  }
  return names;
}

export function batchOf(fp) {
  const names = batchNames();
  return names.get(fp) || String.fromCharCode(65 + (names.size % 26));
}

// 통계에 넣는 판: 끝까지 간 판(CLEAR/GAME OVER) 중 검사 도구를 쓰지 않은 판
const counted = (r) => (r.result === 'CLEAR' || r.result === 'GAME OVER') && !r.usedTool;

// ───────────────────────── 기록 ─────────────────────────

const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function localStamp(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

// 가장 많은 항목 [이름, 개수]. 같은 개수가 여럿이면 이름을 ·로 잇는다. 없으면 null
function topOf(counter) {
  let max = 0;
  for (const n of counter.values()) if (n > max) max = n;
  if (!max) return null;
  const names = [...counter].filter(([, n]) => n === max).map(([name]) => name);
  return [names.join('·'), max];
}

/**
 * 판 하나를 기록한다.
 * @param {object} run 끝난 판 (state.js의 run)
 * @param {'CLEAR'|'GAME OVER'|'중단'} result
 * @param {number} accuracy 정확도(%)
 */
export function recordRound(run, result, accuracy) {
  const diff = CONFIG.difficulties[run.difficulty];
  const barSec = (4 * 60) / CONFIG.song.bpm;
  const bars = CONFIG.song.bars;
  const fp = fingerprintOf(run.difficulty);

  // 플레이 시간: 곡이 진행된 시간(일시정지한 시간은 빼고). CLEAR면 곡 길이.
  const playSec = result === 'CLEAR' ? run.songLength : Math.min(run.songLength, Math.max(0, run.t));

  // Miss가 몰린 구간과 레인
  const bySection = new Map();
  const byLane = new Map();
  for (const note of run.notes) {
    if (note.judged !== 'miss') continue;
    const section = sectionLabelAt(Math.floor(note.t / barSec), bars);
    bySection.set(section, (bySection.get(section) || 0) + 1);
    const key = diff.keyLabels[note.lane];
    byLane.set(key, (byLane.get(key) || 0) + 1);
  }
  const topSection = topOf(bySection);
  const topLane = topOf(byLane);
  const endSection = result === 'GAME OVER' ? sectionLabelAt(Math.floor(run.t / barSec), bars) : '';

  let cause = '';
  if (result === 'GAME OVER') {
    cause = `${endSection} ${fmtTime(run.t)}에 HP 0%`;
    if (topSection) cause += ` · Miss 최다 구간 ${topSection[0]}(${topSection[1]}개)`;
    if (topLane) cause += ` · 최다 레인 ${topLane[0]}(${topLane[1]}개)`;
  } else if (result === '중단') {
    cause = `${fmtTime(Math.max(0, run.t))}에 그만둠`;
  }

  const c = run.counts;
  rows.push({
    no: rows.length ? rows[rows.length - 1].no + 1 : 1,
    fp,
    difficulty: diff.label,
    summary: summaryOf(run.difficulty),
    result,
    score: run.score,
    accuracy: Math.round(accuracy * 10) / 10,
    maxCombo: run.maxCombo,
    perfect: c.perfect,
    great: c.great,
    good: c.good,
    miss: c.miss,
    minHp: run.minHp,
    playSec: Math.round(playSec * 10) / 10,
    endSection,
    topSection: topSection ? `${topSection[0]}(${topSection[1]})` : '',
    topLane: topLane ? `${topLane[0]}(${topLane[1]})` : '',
    cause,
    pauses: run.pauses,
    usedTool: run.usedTool,
    endedAt: localStamp(new Date()),
  });
  if (rows.length > MAX_ROWS) rows = rows.slice(-MAX_ROWS);
  save();
  return rows[rows.length - 1];
}

// ───────────────────────── 통계 ─────────────────────────

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 묶음별 요약: [{ name, fp, difficulty, summary, n, clear, over, score:{min,max,median}, playSec:{...}, overTop:[구간, 판 수], excluded }] */
export function batchStats() {
  const names = batchNames();
  const out = [];
  for (const [fp, name] of names) {
    const all = rows.filter((r) => r.fp === fp);
    const list = all.filter(counted);
    const stat = (field) => {
      const v = list.map((r) => r[field]);
      return v.length ? { min: Math.min(...v), max: Math.max(...v), median: median(v) } : null;
    };
    // 반복 실패 원인: GAME OVER가 가장 자주 난 구간
    const overAt = new Map();
    for (const r of list) if (r.result === 'GAME OVER') overAt.set(r.endSection, (overAt.get(r.endSection) || 0) + 1);
    out.push({
      name,
      fp,
      difficulty: all[0].difficulty,
      summary: all[0].summary,
      n: list.length,
      clear: list.filter((r) => r.result === 'CLEAR').length,
      over: list.filter((r) => r.result === 'GAME OVER').length,
      score: stat('score'),
      playSec: stat('playSec'),
      overTop: topOf(overAt),
      excluded: all.length - list.length,
    });
  }
  return out;
}

export const target = BATCH_TARGET;
export const count = () => rows.length;
export const last = () => rows[rows.length - 1] || null;

// ───────────────────────── CSV ─────────────────────────

const COLUMNS = [
  ['번호', (r) => r.no],
  ['묶음', (r, ctx) => ctx.names.get(r.fp)],
  ['묶음 회차', (r, ctx) => ctx.order.get(r) || ''],
  ['통계 포함', (r) => (counted(r) ? 'O' : 'X')],
  ['난이도', (r) => r.difficulty],
  ['설정', (r) => r.summary],
  ['설정 지문', (r) => r.fp],
  ['결과', (r) => r.result],
  ['점수', (r) => r.score],
  ['정확도(%)', (r) => r.accuracy],
  ['최대 콤보', (r) => r.maxCombo],
  ['Perfect', (r) => r.perfect],
  ['Great', (r) => r.great],
  ['Good', (r) => r.good],
  ['Miss', (r) => r.miss],
  ['최저 HP(%)', (r) => r.minHp],
  ['플레이 시간(초)', (r) => r.playSec],
  ['GAME OVER 구간', (r) => r.endSection],
  ['Miss 최다 구간', (r) => r.topSection],
  ['Miss 최다 레인', (r) => r.topLane],
  ['실패 원인', (r) => r.cause],
  ['일시정지 횟수', (r) => r.pauses],
  ['검사 도구 사용', (r) => (r.usedTool ? 'O' : '')],
  ['끝난 시각', (r) => r.endedAt],
];

const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv() {
  const names = batchNames();
  const order = new Map(); // 통계에 넣는 판의 묶음 안 순번
  const seen = new Map();
  for (const r of rows) {
    if (!counted(r)) continue;
    const k = (seen.get(r.fp) || 0) + 1;
    seen.set(r.fp, k);
    order.set(r, k);
  }
  const ctx = { names, order };
  const lines = [COLUMNS.map(([h]) => h).join(',')];
  for (const r of rows) lines.push(COLUMNS.map(([, get]) => csvCell(get(r, ctx))).join(','));
  return lines.join('\r\n') + '\r\n';
}

// 엑셀에서 한글이 깨지지 않도록 BOM을 붙여 내려받는다
export function downloadCsv(filename = 'playlog.csv') {
  const blob = new Blob(['﻿' + toCsv()], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function clearLog() {
  rows = [];
  save();
}

export function initPlaylog() {
  rows = load();
}
