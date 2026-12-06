// 상태 정의
//
// 상태 머신(단일): ready → playing ⇄ paused → won / lost → ready
//
// 값은 두 묶음으로 나눈다.
//   run     : 현재 판의 값. 새 판을 시작할 때마다 createRun()으로 통째로 새로 만든다. (T02-C08, C09, C22)
//   persist : 판이 바뀌어도 유지하는 값. (카드 4에서 localStorage에 저장한다. 지금은 메모리에만 있다.)

import { CONFIG } from './config.js';
import { buildChart } from './chart.js';

// 보존하는 값
export const persist = {
  difficulty: 'easy', // 마지막으로 고른 난이도
};

// 앱 전체에서 하나뿐인 상태
export const app = {
  state: 'ready', // 'ready' | 'playing' | 'paused' | 'won' | 'lost'
  run: null,
  pauseReason: '', // 'user' | 'blur' | 'stall'
};

// 새 판 만들기. 초기화되는 값의 전체 목록이 곧 이 객체다.
export function createRun(difficultyId) {
  const diff = CONFIG.difficulties[difficultyId];
  const song = CONFIG.song;
  const beatSec = 60 / song.bpm;
  const leadIn = song.leadInBeats * beatSec;
  const songLength = song.bars * 4 * beatSec;

  const notes = buildChart(diff, song);
  const lanes = diff.keys.map(() => []);
  for (const note of notes) lanes[note.lane].push(note);

  return {
    difficulty: difficultyId,
    notes, // 전체 노트 (시각 순)
    lanes, // 레인별 노트
    heads: lanes.map(() => 0), // 레인별로 아직 판정하지 않은 첫 노트의 위치
    firstAlive: 0, // 그릴 때 건너뛸 수 있는, 이미 판정된 앞쪽 노트 수
    t: -leadIn - 0.06, // 곡 시각(초). 0이 첫 박
    songLength,
    endTime: songLength + song.tailSec,
    score: 0,
    combo: 0,
    maxCombo: 0,
    hp: CONFIG.hp.start,
    minHp: CONFIG.hp.start, // 이번 판에서 가장 낮았던 HP (플레이 기록용)
    pauses: 0, // 이번 판에서 일시정지한 횟수 (플레이 기록용)
    usedTool: false, // 검사 도구로 보낸 입력이 섞였는지 (플레이 기록에서 통계 제외)
    counts: { perfect: 0, great: 0, good: 0, miss: 0 },
    presses: 0, // 레인 키 입력을 처리한 횟수 (입력 1회 = 1 증가)
    lastJudge: null, // { grade, lane, dt }
    silent: false, // 오디오 시계를 쓸 수 없어 무음으로 진행 중인지
  };
}
