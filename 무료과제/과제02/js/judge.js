// 판정, 점수, 콤보, HP 계산
// 화면이나 소리를 건드리지 않고 run 값만 바꾼다.

import { CONFIG } from './config.js';

// 시간 차이(절댓값, 초)에 해당하는 판정. 범위 밖이면 null.
export function gradeOf(absDt) {
  const j = CONFIG.judge;
  if (absDt <= j.perfect) return 'perfect';
  if (absDt <= j.great) return 'great';
  if (absDt <= j.good) return 'good';
  return null;
}

// 곡 시각 t까지 판정선을 지나쳐 버린 노트를 Miss로 처리한다. 처리한 개수를 돌려준다.
export function sweepMisses(run, diff, t) {
  const limit = CONFIG.judge.good;
  let missed = 0;
  for (let lane = 0; lane < run.lanes.length; lane++) {
    const list = run.lanes[lane];
    let i = run.heads[lane];
    while (i < list.length && run.hp > 0 && t - list[i].t > limit) {
      list[i].judged = 'miss';
      run.counts.miss += 1;
      run.combo = 0;
      run.hp = Math.max(0, run.hp - diff.missDamage);
      if (run.hp < run.minHp) run.minHp = run.hp;
      run.lastJudge = { grade: 'miss', lane, dt: null };
      missed += 1;
      i += 1;
    }
    run.heads[lane] = i;
    if (run.hp <= 0) break; // HP 0%: 여기서 판이 끝난다
  }
  return missed;
}

// 레인 키 입력 1회를 판정한다. 입력 1회는 노트를 최대 1개만 처리한다. (T02-C06)
// 판정 범위 안에 노트가 없으면 아무 일도 일어나지 않는다(감점 없음). 판정 이름 또는 null을 돌려준다.
export function applyHit(run, diff, lane, t) {
  const list = run.lanes[lane];
  const i = run.heads[lane];
  if (i >= list.length) return null;

  const note = list[i];
  const dt = t - note.t;
  const grade = gradeOf(Math.abs(dt));
  if (!grade) return null;

  note.judged = grade;
  run.heads[lane] = i + 1;
  run.counts[grade] += 1;
  run.score += CONFIG.score[grade];
  run.combo += 1;
  if (run.combo > run.maxCombo) run.maxCombo = run.combo;

  // 콤보가 기준 이상인 동안 Perfect/Great마다 회복
  if ((grade === 'perfect' || grade === 'great') && run.combo >= diff.regenCombo) {
    run.hp = Math.min(CONFIG.hp.max, run.hp + CONFIG.hp.regenPerHit);
  }

  run.lastJudge = { grade, lane, dt };
  return grade;
}

// 정확도(%): 지금까지 판정한 노트 기준
export function accuracyOf(run) {
  const c = run.counts;
  const judged = c.perfect + c.great + c.good + c.miss;
  if (!judged) return 0;
  return (run.score / (judged * CONFIG.score.perfect)) * 100;
}
