// 리듬 양성소: 설정값
// 난이도와 규칙에 관한 값은 전부 이 파일의 CONFIG 한 곳에 모은다.
// 카드 3(T02-C20)에서는 이 중 "한 개"만 바꿔서 변경 전후를 비교한다.

export const CONFIG = {
  // 판정 범위(초). 노트 시각과 입력 시각의 차이(절댓값)가 이 값 이하이면 해당 판정.
  judge: {
    perfect: 0.040,
    great: 0.080,
    good: 0.120, // 이 범위를 넘기면 Miss
  },

  // 판정별 점수
  score: { perfect: 100, great: 70, good: 40, miss: 0 },

  // HP(%) 공통값
  hp: {
    start: 100,
    max: 100,
    regenPerHit: 1, // 회복 조건을 만족한 Perfect/Great 1회당 회복량
  },

  // 곡: 코드로 만든 곡 (구성은 song.js, 소리는 synth.js)
  song: {
    title: '기초 훈련',
    bpm: 120,
    bars: 32, // 4/4박자 32마디 = 64초
    leadInBeats: 4, // 첫 박 전에 들려주는 예비 박 수
    tailSec: 1.0, // 마지막 박 뒤 여유 시간
  },

  // 난이도별 값
  difficultyOrder: ['easy', 'normal', 'hard'],
  difficulties: {
    easy: {
      label: 'Easy',
      keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], // event.code (키보드의 물리적 위치)
      keyLabels: ['D', 'F', 'J', 'K'],
      missDamage: 8, // Miss 1회당 HP 감소(%)
      regenCombo: 30, // 이 콤보 이상이면 회복 시작
      approachSec: 1.6, // 노트가 화면 위에서 판정선까지 내려오는 시간(초). 작을수록 빠름
      chart: {
        seed: 20261201, // 같은 시드 = 매번 같은 채보
        layers: ['kick', 'snare', 'lead', 'bass'], // 노트를 놓을 악기 (곡에서 이 악기가 소리 나는 자리에만 노트)
        introBars: 2, // 처음 몇 마디는 4분음표만
        onBeat: 0.85, // 정박(4분음표)에 노트가 놓일 확률
        offBeat: 0, // 8분음표 엇박에 놓일 확률
        sixteenth: 0, // 16분음표 자리에 놓일 확률
        chord: 0, // 정박에서 동시치기(2개)가 될 확률
      },
    },
    normal: {
      label: 'Normal',
      keys: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'],
      keyLabels: ['S', 'D', 'F', 'J', 'K', 'L'],
      missDamage: 7, // 카드 3 변경 후 묶음: 10 → 7 (변경 전 10판 모두 Miss 10개째에 GAME OVER)
      regenCombo: 50,
      approachSec: 1.4,
      chart: {
        seed: 20261202,
        layers: ['kick', 'snare', 'lead', 'bass', 'arp'],
        introBars: 2,
        onBeat: 0.9,
        offBeat: 0.35,
        sixteenth: 0,
        chord: 0.08,
      },
    },
    hard: {
      label: 'Hard',
      keys: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
      keyLabels: ['A', 'S', 'D', 'F', 'J', 'K', 'L', ';'],
      missDamage: 12,
      regenCombo: 70,
      approachSec: 1.2,
      chart: {
        seed: 20261203,
        layers: ['kick', 'snare', 'lead', 'bass', 'arp', 'hat'],
        introBars: 2,
        onBeat: 0.95,
        offBeat: 0.7,
        sixteenth: 0.12,
        chord: 0.2,
      },
    },
  },

  // 채보 생성 공통 규칙: 같은 레인에 다시 노트를 놓으려면 16분음표 몇 칸 이상 떨어져야 하는지
  chartMinSameLaneSteps: 3,

  // 루프 안전장치 (난이도 값이 아님)
  loop: {
    stallMs: 500, // 화면 갱신이 이만큼 끊기면 자동 일시정지
    clockDeadMs: 1500, // 오디오 시계가 이만큼 멈춰 있으면 무음 시계로 전환
  },
};
