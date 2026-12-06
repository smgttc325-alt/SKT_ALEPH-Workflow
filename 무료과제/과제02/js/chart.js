// 채보 생성기
//
// 노트는 곡(song.js)에서 실제로 소리가 나는 자리에만 놓는다. 난이도마다
// 어떤 악기를 따라갈지(layers)와 박자 자리별로 노트를 놓을 확률을 CONFIG에서 정한다.
// 고정 시드 난수로 만들기 때문에 같은 난이도·같은 설정이면 항상 같은 채보가 나온다.
// (카드 3에서 "같은 조건"으로 비교하기 위한 전제)
//
// 레인 고르기 규칙
//   멜로디(lead)·분산화음(arp): 음이 높을수록 오른쪽 레인
//   킥·베이스: 왼손 쪽 레인 / 스네어·하이햇: 오른손 쪽 레인
//   같은 레인에 연달아 너무 빨리 오지 않게 한다

import { CONFIG } from './config.js';
import { buildSong } from './song.js';

// 한 자리에 여러 악기가 겹치면 이 순서로 앞선 악기를 따라 레인을 고른다
const PRIORITY = ['lead', 'snare', 'kick', 'arp', 'bass', 'hat', 'crash'];
// 멜로디 음높이를 레인에 대응시키는 범위 (이 곡의 멜로디가 고르게 퍼지도록 맞춘 값)
const PITCH_LOW = 66;
const PITCH_HIGH = 82;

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
  const layers = new Set(rule.layers);
  const { byStep, endStep } = buildSong(song);

  const laneCount = diff.keys.length;
  const half = laneCount / 2;
  const stepSec = 60 / song.bpm / 4; // 16분음표 한 칸
  const introSteps = rule.introBars * 16;
  const minGap = CONFIG.chartMinSameLaneSteps;

  const allLanes = Array.from({ length: laneCount }, (_, i) => i);
  const leftLanes = allLanes.filter((l) => l < half);
  const rightLanes = allLanes.filter((l) => l >= half);
  const lastStep = new Array(laneCount).fill(-Infinity);
  let lastLane = -1;
  const notes = [];

  function poolFor(event) {
    switch (event.layer) {
      case 'lead':
      case 'arp': {
        const ratio = Math.max(0, Math.min(1, (event.midi - PITCH_LOW) / (PITCH_HIGH - PITCH_LOW)));
        const target = Math.round(ratio * (laneCount - 1));
        return allLanes.filter((l) => Math.abs(l - target) <= 1);
      }
      case 'kick':
      case 'bass':
        return leftLanes;
      case 'snare':
      case 'hat':
        return rightLanes;
      default:
        return allLanes;
    }
  }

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

  for (let step = 0; step <= endStep; step++) {
    const here = (byStep.get(step) || []).filter((e) => layers.has(e.layer));
    if (!here.length) continue;

    const pos = step % 4; // 0: 정박, 2: 8분 엇박, 1·3: 16분
    const intro = step < introSteps;
    let chance;
    if (step === endStep) chance = 1; // 마지막 한 방은 항상 노트
    else if (pos === 0) chance = intro ? 1 : rule.onBeat;
    else if (intro) chance = 0;
    else chance = pos === 2 ? rule.offBeat : rule.sixteenth;

    if (rng() >= chance) continue;

    here.sort((a, b) => PRIORITY.indexOf(a.layer) - PRIORITY.indexOf(b.layer));
    let lane = pick(step, poolFor(here[0]));
    if (lane < 0) lane = pick(step, allLanes);
    if (lane < 0) continue;
    add(step, lane);

    // 동시치기: 두 가지 이상 악기가 겹치는 정박에서, 반대쪽 손 레인에 하나 더
    const kinds = new Set(here.map((e) => e.layer)).size;
    if (pos === 0 && !intro && kinds >= 2 && rng() < rule.chord) {
      const other = pick(step, lane < half ? rightLanes : leftLanes);
      if (other >= 0) add(step, other);
    }
  }

  return notes;
}
