// 상태 정의
//
// 상태 머신(단일): ready → playing ⇄ paused → won / lost → ready
//
// 값은 두 묶음으로 나눈다.
//   run     : 현재 판의 값. 새 판을 시작할 때마다 createRun()으로 통째로 새로 만든다. (T02-C08, C09, C22)
//   persist : 판이 바뀌어도 유지하는 값. 브라우저(localStorage)에 저장해서 재접속 뒤에도 남는다. (T02-C23)
//             저장·불러오기와 검증은 save.js가 맡는다.

import { CONFIG } from './config.js';
import { buildChart } from './chart.js';

// 보존하는 값의 기본값. 처음 접속했거나 저장값이 비었거나 손상됐을 때 이 값으로 시작한다. (T02-C24, C25)
export function defaultPersist() {
  return {
    difficulty: 'easy', // 마지막으로 고른 난이도
    best: { easy: 0, normal: 0, hard: 0 }, // 난이도별 최고 점수 (CLEAR·GAME OVER로 끝난 판만. 중간에 그만둔 판은 제외)
    options: {
      hitSound: true, // 타격음 (카드 5)
      reduceMotion: systemReducesMotion(), // 움직임 줄이기 (카드 5). 기본값은 운영체제의 "애니메이션 줄이기" 설정을 따른다
    },
  };
}

// 운영체제에서 애니메이션 줄이기를 켜 두었는지 (prefers-reduced-motion)
export function systemReducesMotion() {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

// 보존하는 값 (실제 값은 시작할 때 저장값에서 불러와 채운다)
export const persist = defaultPersist();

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
