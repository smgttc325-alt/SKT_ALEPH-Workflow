// 채보 생성기
// 고정 시드 난수로 만들기 때문에 같은 난이도·같은 설정이면 항상 같은 채보가 나온다.
// (카드 3에서 "같은 조건"으로 비교하기 위한 전제)

import { CONFIG } from './config.js';

// 시드 기반 난수 (mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {object} diff CONFIG.difficulties의 항목
 * @param {object} song CONFIG.song
 * @returns {{t:number, lane:number, judged:(string|null)}[]} 시각 순으로 정렬된 노트 목록
 */
export function buildChart(diff, song) {
  const rule = diff.chart;
  const rng = mulberry32(rule.seed);
  const laneCount = diff.keys.length;
  const half = laneCount / 2;
  const stepSec = 60 / song.bpm / 4; // 16분음표 한 칸
  const totalSteps = song.bars * 16;
  const introSteps = rule.introBars * 16;
  const minGap = CONFIG.chartMinSameLaneSteps;

  const allLanes = Array.from({ length: laneCount }, (_, i) => i);
  const leftLanes = allLanes.filter((l) => l < half);
  const rightLanes = allLanes.filter((l) => l >= half);
  const lastStep = new Array(laneCount).fill(-Infinity);
  let lastLane = -1;
  const notes = [];

  // 후보 레인 중에서 하나 고른다. 직전 레인과 너무 가까운 같은 레인은 피한다.
  function pick(step, pool) {
    const free = pool.filter((l) => step - lastStep[l] >= minGap);
    const preferred = free.filter((l) => l !== lastLane);
    const candidates = preferred.length ? preferred : free;
    if (!candidates.length) return -1;
    return candidates[Math.floor(rng() * candidates.length)];
  }

  function add(step, lane) {
    notes.push({ t: step * stepSec, lane, judged: null });
    lastStep[lane] = step;
    lastLane = lane;
  }

  for (let step = 0; step < totalSteps; step++) {
    const pos = step % 4; // 0: 정박, 2: 8분 엇박, 1·3: 16분
    const intro = step < introSteps;
    let chance;
    if (pos === 0) chance = intro ? 1 : rule.onBeat;
    else if (intro) chance = 0;
    else chance = pos === 2 ? rule.offBeat : rule.sixteenth;

    if (rng() >= chance) continue;

    const lane = pick(step, allLanes);
    if (lane < 0) continue;
    add(step, lane);

    // 동시치기: 반대쪽 손 레인에 하나 더
    if (pos === 0 && !intro && rng() < rule.chord) {
      const other = pick(step, lane < half ? rightLanes : leftLanes);
      if (other >= 0) add(step, other);
    }
  }

  return notes;
}
