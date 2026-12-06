// 곡 정의: 코드로 만든 곡 한 곡
//
// 소리(synth.js)와 채보(chart.js)가 모두 여기서 만든 "같은 이벤트 목록"을 쓴다.
// 그래서 노트는 항상 실제로 소리가 나는 자리(킥, 스네어, 멜로디 등)에 놓인다.
//
// 시간 단위는 16분음표 한 칸(step)이다. step 0이 곡의 첫 박이고,
// 음수 step은 시작 전 예비 박이다.

// 코드 진행: 1마디에 하나씩, 4마디가 한 바퀴 (Am - F - C - G)
// root: 베이스 음, tones: 패드(화음) 음. 숫자는 MIDI 음 번호 (69 = A4 = 440Hz)
const PROGRESSION = [
  { name: 'Am', root: 45, tones: [57, 60, 64] },
  { name: 'F', root: 41, tones: [57, 60, 65] },
  { name: 'C', root: 48, tones: [55, 60, 64] },
  { name: 'G', root: 43, tones: [55, 59, 62] },
];

// 곡 구성 (합계 32마디). 설정한 마디 수가 더 길면 verse부터 다시 반복한다.
const FORM = [
  ['intro', 4],
  ['verse', 8],
  ['build', 4],
  ['chorus', 8],
  ['break', 4],
  ['chorus', 4],
];
const FORM_BARS = FORM.reduce((sum, [, length]) => sum + length, 0);
const LOOP_FROM = 4; // 반복할 때 돌아갈 마디 (verse 시작)

// 후렴 멜로디: 마디마다 [마디 안의 step, 음, 길이(step)]
const HOOK = [
  [[0, 76, 3], [3, 74, 3], [6, 72, 2], [8, 74, 2], [10, 76, 2], [12, 79, 2], [14, 76, 2]], // Am
  [[0, 77, 3], [3, 76, 3], [6, 72, 2], [8, 69, 4], [12, 72, 2], [14, 74, 2]], // F
  [[0, 76, 3], [3, 79, 3], [6, 76, 2], [8, 72, 4], [12, 74, 2], [14, 76, 2]], // C
  [[0, 74, 3], [3, 71, 3], [6, 67, 2], [8, 71, 2], [10, 74, 2], [12, 79, 4]], // G
];
const HOOK_RISE = [[0, 74, 4], [4, 76, 4], [8, 79, 4], [12, 81, 4]]; // 8마디 후렴의 끝: 올라가며 넘김
const HOOK_FALL = [[0, 79, 4], [4, 76, 4], [8, 74, 4], [12, 71, 4]]; // 곡의 마지막 마디: 내려오며 끝냄

// 간주(break)의 느린 멜로디
const BREAK_LINE = [
  [[0, 76, 8], [8, 72, 8]],
  [[0, 77, 8], [8, 72, 8]],
  [[0, 76, 8], [8, 79, 8]],
  [[0, 74, 12]],
];

const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];
const SIXTEENTHS = Array.from({ length: 16 }, (_, i) => i);

function sectionAt(bar) {
  let b = bar;
  if (b >= FORM_BARS) b = LOOP_FROM + ((b - FORM_BARS) % (FORM_BARS - LOOP_FROM));
  let start = 0;
  for (const [name, length] of FORM) {
    if (b < start + length) return { name, index: b - start, length };
    start += length;
  }
  return { name: 'verse', index: 0, length: 8 };
}

const SECTION_LABEL = { intro: '인트로', verse: '벌스', build: '고조', chorus: '후렴', break: '간주' };

/**
 * 마디 번호(0부터)가 속한 구간의 이름. 같은 구간이 두 번 이상 나오면 번호를 붙인다 (후렴1, 후렴2).
 * 플레이 기록에서 Miss가 몰린 곳과 GAME OVER 지점을 적을 때 쓴다.
 * @param {number} bar 마디 번호
 * @param {number} totalBars 곡의 마디 수 (CONFIG.song.bars)
 */
export function sectionLabelAt(bar, totalBars) {
  if (bar < 0) return '예비 박';
  if (bar >= totalBars) return '마지막 음';
  const b = bar >= FORM_BARS ? LOOP_FROM + ((bar - FORM_BARS) % (FORM_BARS - LOOP_FROM)) : bar;
  const seen = {};
  let start = 0;
  for (const [name, length] of FORM) {
    seen[name] = (seen[name] || 0) + 1;
    if (b < start + length) {
      const repeats = FORM.filter(([n]) => n === name).length;
      return SECTION_LABEL[name] + (repeats > 1 ? seen[name] : '');
    }
    start += length;
  }
  return SECTION_LABEL.verse;
}

let cacheKey = '';
let cache = null;

/**
 * 곡 전체의 이벤트 목록을 만든다. 같은 설정이면 항상 같은 결과다.
 * @param {object} song CONFIG.song
 * @returns {{events: object[], byStep: Map<number, object[]>, endStep: number}}
 *   event = { step, layer, midi?, len?, vel?, tones?, open?, accent? }
 *   layer: count(예비 박) kick snare hat crash bass pad arp lead riser
 */
export function buildSong(song) {
  const key = [song.bars, song.leadInBeats].join('|');
  if (cache && key === cacheKey) return cache;

  const events = [];
  const add = (step, layer, extra = {}) => events.push({ step, layer, ...extra });

  // 예비 박
  for (let i = 0; i < song.leadInBeats; i++) {
    add((i - song.leadInBeats) * 4, 'count', { accent: i === 0 });
  }

  for (let bar = 0; bar < song.bars; bar++) {
    const s0 = bar * 16;
    const chord = PROGRESSION[bar % 4];
    const { name, index, length } = sectionAt(bar);
    const last = index === length - 1;
    const at = (steps, layer, extra) => steps.forEach((st) => add(s0 + st, layer, extra));

    switch (name) {
      case 'intro':
        at([0, 8], 'kick', { vel: 0.8 });
        at([2, 6, 10, 14], 'hat', { vel: 0.3 });
        if (last) at([12, 14], 'snare', { vel: 0.6 });
        add(s0, 'bass', { midi: chord.root, len: 16, vel: 0.6 });
        add(s0, 'pad', { tones: chord.tones, len: 16, vel: 0.8 });
        break;

      case 'verse':
        at([0, 8, index % 2 ? 10 : 6], 'kick');
        at([4, 12], 'snare', { vel: 0.8 });
        at(EIGHTHS, 'hat', { vel: 0.35 });
        for (const [st, octave, len] of [[0, 0, 3], [3, 0, 3], [6, 12, 2], [8, 0, 2], [10, 0, 2], [14, 12, 2]]) {
          add(s0 + st, 'bass', { midi: chord.root + octave, len });
        }
        [0, 1, 2, 1, 0, 1, 2, 1].forEach((k, i) => add(s0 + i * 2, 'arp', { midi: chord.tones[k] + 12, vel: 0.5 }));
        add(s0, 'pad', { tones: chord.tones, len: 16, vel: 0.6 });
        break;

      case 'build': {
        at([0, 4, 8, 12], 'kick', { vel: 0.9 });
        const roll = [[4, 12], [0, 4, 8, 12], EIGHTHS, SIXTEENTHS][Math.min(index, 3)];
        for (const st of roll) {
          add(s0 + st, 'snare', { vel: 0.35 + 0.55 * ((index * 16 + st) / (length * 16)) });
        }
        at(EIGHTHS, 'bass', { midi: chord.root, len: 2, vel: 0.8 });
        add(s0, 'pad', { tones: chord.tones, len: 16, vel: 0.5 + 0.1 * index });
        if (index === 0) add(s0, 'riser', { len: length * 16 });
        break;
      }

      case 'chorus': {
        if (index === 0) add(s0, 'crash');
        at([0, 4, 8, 12], 'kick');
        at([4, 12], 'snare');
        at([1, 3, 5, 7, 9, 11, 13, 15], 'hat', { vel: 0.25 });
        at([2, 6, 10, 14], 'hat', { vel: 0.4, open: true });
        for (const st of EIGHTHS) add(s0 + st, 'bass', { midi: chord.root + (st % 4 ? 12 : 0), len: 2 });
        const line = bar === song.bars - 1 ? HOOK_FALL : index === 7 ? HOOK_RISE : HOOK[index % 4];
        for (const [st, midi, len] of line) add(s0 + st, 'lead', { midi, len });
        add(s0, 'pad', { tones: chord.tones, len: 16, vel: 0.7 });
        break;
      }

      case 'break': {
        const up = [...chord.tones, chord.tones[0] + 12];
        for (const st of SIXTEENTHS) add(s0 + st, 'arp', { midi: up[st % 4] + 12, vel: st % 4 ? 0.3 : 0.45 });
        for (const [st, midi, len] of BREAK_LINE[index % 4]) add(s0 + st, 'lead', { midi, len, vel: 0.7 });
        add(s0, 'bass', { midi: chord.root, len: 16, vel: 0.6 });
        add(s0, 'pad', { tones: chord.tones, len: 16, vel: 0.9 });
        if (last) at([8, 10, 12, 14], 'snare', { vel: 0.5 }); // 후렴으로 넘어가는 필인
        break;
      }

      default:
        break;
    }
  }

  // 마무리: 곡 끝 박에 한 번 크게 친다
  const endStep = song.bars * 16;
  add(endStep, 'crash');
  add(endStep, 'kick');
  add(endStep, 'bass', { midi: 33, len: 16 });
  add(endStep, 'pad', { tones: [57, 60, 64], len: 16 });
  add(endStep, 'lead', { midi: 69, len: 12 });

  events.sort((a, b) => a.step - b.step);
  const byStep = new Map();
  for (const event of events) {
    if (!byStep.has(event.step)) byStep.set(event.step, []);
    byStep.get(event.step).push(event);
  }

  cacheKey = key;
  cache = { events, byStep, endStep };
  return cache;
}
