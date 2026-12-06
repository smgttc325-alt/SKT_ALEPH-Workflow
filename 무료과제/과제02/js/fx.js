// 효과 (카드 5: T02-C26, C27)
//
// 효과는 아래 이벤트에서만, 이벤트 1번에 1번 실행한다. 다른 곳에서는 효과를 시작하지 않는다.
//
//   이벤트                       효과                                         옵션으로 줄이기·끄기
//   노트를 침 (Perfect·Great·Good) 그 레인에 빛줄기 (0.25초)                     움직임 줄이기 → 그리지 않음
//                                판정 글자 팝업 (커졌다가 제자리, 0.2초)          움직임 줄이기 → 움직이지 않는 글자
//                                타격음 1번                                    타격음 끄기 → 소리 없음
//   노트를 놓침 (Miss)            판정 글자 팝업                                 움직임 줄이기 → 움직이지 않는 글자
//   판이 끝남 (CLEAR·GAME OVER)   결과 카드 등장 + 판정선에서 빛이 퍼짐 (1초)       움직임 줄이기 → 둘 다 하지 않음
//
// 옵션을 켜는 순간 진행 중인 효과도 바로 멈춘다(빛줄기·빛 퍼짐을 지우고, 나는 중인 타격음도 끈다).
// 판정 글자 자체는 효과가 아니라 정보라서 움직임 줄이기를 켜도 보인다(움직이지만 않음).
// 노트가 떨어지는 것은 게임 진행 자체라서 효과가 아니다.
//
// 효과 시각은 화면 시계(performance.now)로 잰다. 일시정지 중에는 그리지 않으므로 그동안 끝난다.

export const FX_MS = {
  beam: 250,
  popup: 200,
  result: 1000,
};

export const fx = {
  beams: [], // { lane, grade, at }
  popupAt: -Infinity, // 마지막 판정 글자 팝업을 시작한 시각
  result: null, // { won, at }
  // 효과를 실제로 실행한 횟수 (이번 접속 누적, 검사용: T02-C26)
  counts: { beam: 0, popup: 0, hitSound: 0, result: 0 },
};

// 노트를 침. 타격음은 소리를 낼 수 있을 때 main.js가 내고 playSound()의 결과를 넘긴다.
export function onHit(lane, grade, now, options, soundPlayed) {
  if (!options.reduceMotion) {
    fx.beams.push({ lane, grade, at: now });
    fx.counts.beam += 1;
    startPopup(now);
  }
  if (soundPlayed) fx.counts.hitSound += 1;
}

// 노트를 놓침 (같은 순간 여러 개를 놓쳐도 팝업은 1번)
export function onMiss(now, options) {
  if (!options.reduceMotion) startPopup(now);
}

function startPopup(now) {
  fx.popupAt = now;
  fx.counts.popup += 1;
}

// 판이 끝남. 결과 연출을 시작했으면 true
export function onResult(won, now, options) {
  if (options.reduceMotion) return false;
  fx.result = { won, at: now };
  fx.counts.result += 1;
  return true;
}

// 결과 연출이 아직 진행 중인지
export function resultActive(now) {
  return Boolean(fx.result) && now - fx.result.at < FX_MS.result;
}

// 진행 중인 효과를 모두 멈춘다 (움직임 줄이기를 켰을 때, 새 판·준비 화면으로 갈 때)
export function clearFx() {
  fx.beams.length = 0;
  fx.popupAt = -Infinity;
  fx.result = null;
}
