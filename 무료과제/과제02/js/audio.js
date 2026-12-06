// 소리 재생과 게임 시계
//
// 게임 시각(곡 시각)은 "지금 스피커에서 나오고 있는 소리의 위치"를 기준으로 계산한다.
// 화면 프레임 수를 세는 방식이 아니어서 음악과 노트가 어긋나지 않는다.
//
// 일시정지는 소리를 멈추고 곡 시각을 기억해 두는 방식이다. 재개할 때는 그 시각부터
// 소리를 다시 틀면서 기준 시각(startAt)을 새로 잡는다. (T02-C14, C15)
//
// 오디오를 쓸 수 없는 환경(장치 없음, 브라우저가 재생을 막음)에서는
// performance.now() 기준의 무음 시계로 바꿔서 게임이 멈추지 않게 한다.

const PRE_ROLL = 0.06; // 재생을 예약할 때 두는 여유(초)
const noop = () => {};

let ctx = null;
let master = null;
let source = null; // 지금 재생 중인 소리 (한 번에 하나뿐)
let track = null; // 만들어 둔 클릭음 트랙 (곡을 만들지 못했을 때 대신 쓴다)
let trackKey = '';
let music = null; // synth.js가 미리 녹음해 둔 곡
let sfxGain = null; // 타격음 전용 음량 (카드 5). 끄면 0으로 바로 내려서 나는 중인 소리도 멈춘다
let hitBuffer = null; // 타격음 (처음 쓸 때 한 번 만든다)
let sfxOn = true;
const SFX_VOLUME = 0.32;
let musicKey = '';

// 곡과 박자가 맞는지 확인하는 열쇠. 설정이 바뀌면 녹음해 둔 곡을 쓰지 않는다.
const songKey = (song) => [song.bpm, song.bars, song.leadInBeats].join('|');

function getContext() {
  if (ctx) return ctx;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  try {
    ctx = new AudioContextClass({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    sfxGain = ctx.createGain();
    sfxGain.gain.value = sfxOn ? SFX_VOLUME : 0;
    sfxGain.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

function wakeContext() {
  if (ctx.state === 'running') return;
  try {
    const p = ctx.resume();
    if (p && p.catch) p.catch(noop);
  } catch {
    /* 재생이 막힌 경우: 무음 시계 전환은 main.js의 감시가 처리한다 */
  }
}

function stopSource() {
  if (!source) return;
  try {
    source.stop();
  } catch {
    /* 이미 끝난 소리 */
  }
  source.disconnect();
  source = null;
}

// 재생할 소리: 녹음해 둔 곡이 있으면 곡, 없으면 클릭음 메트로놈
function getTrack(song) {
  if (music && musicKey === songKey(song)) return music;
  return getClickTrack(song);
}

// 클릭음 메트로놈 트랙을 만든다. 맨 앞에 예비 박이 들어 있다.
function getClickTrack(song) {
  const key = [ctx.sampleRate, song.bpm, song.bars, song.leadInBeats, song.tailSec].join('|');
  if (track && trackKey === key) return track;

  const sr = ctx.sampleRate;
  const beatSec = 60 / song.bpm;
  const totalBeats = song.leadInBeats + song.bars * 4;
  const length = Math.ceil((totalBeats * beatSec + song.tailSec) * sr);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);

  const clickLen = Math.floor(0.05 * sr);
  const attack = Math.floor(0.001 * sr);
  const decay = 0.008 * sr;

  for (let b = 0; b < totalBeats; b++) {
    const lead = b < song.leadInBeats;
    const accent = !lead && (b - song.leadInBeats) % 4 === 0; // 마디 첫 박
    const freq = lead ? 1568 : accent ? 1175 : 784;
    const amp = lead ? 0.6 : accent ? 0.9 : 0.5;
    const offset = Math.round(b * beatSec * sr);
    for (let n = 0; n < clickLen && offset + n < length; n++) {
      const env = Math.min(1, n / attack) * Math.exp(-n / decay);
      data[offset + n] += Math.sin((2 * Math.PI * freq * n) / sr) * env * amp;
    }
  }

  track = buffer;
  trackKey = key;
  return buffer;
}

// 타격음: 짧은 '틱' (높은 사인파 + 아주 짧은 잡음, 40ms)
function getHitBuffer() {
  if (hitBuffer) return hitBuffer;
  const sr = ctx.sampleRate;
  const length = Math.floor(0.04 * sr);
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  let seed = 7;
  for (let n = 0; n < length; n++) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 2147483647) * 2 - 1;
    const env = Math.min(1, n / (0.001 * sr)) * Math.exp(-n / (0.006 * sr));
    data[n] = (Math.sin((2 * Math.PI * 2093 * n) / sr) * 0.7 + noise * 0.3 * Math.exp(-n / (0.002 * sr))) * env;
  }
  hitBuffer = buffer;
  return buffer;
}

export const transport = {
  mode: 'perf', // 'audio': 오디오 시계 / 'perf': 무음 시계
  song: null,
  leadIn: 0,
  startAt: 0, // 오디오 시계에서 곡 시각 0에 해당하는 시각(초)
  base: 0, // 무음 시계에서 곡 시각 0에 해당하는 performance.now() 값(ms)

  // 이 브라우저에서 소리를 낼 수 있는지 (AudioContext를 만들지 않고 확인만)
  available() {
    return Boolean(window.AudioContext || window.webkitAudioContext);
  },

  // 미리 녹음한 곡을 등록한다
  setMusic(buffer, song) {
    music = buffer;
    musicKey = songKey(song);
  },

  // 지금 재생하는 소리가 녹음한 곡인지 (아니면 클릭음)
  usingMusic() {
    return Boolean(source && music && source.buffer === music);
  },

  // 새 판: 예비 박부터 재생한다.
  begin(song) {
    this.song = song;
    this.leadIn = (song.leadInBeats * 60) / song.bpm;
    this.mode = getContext() ? 'audio' : 'perf';
    this.playFrom(-this.leadIn);
  },

  // 곡 시각 t0부터 재생한다. 호출할 때마다 기준 시각을 새로 잡는다.
  playFrom(t0) {
    stopSource();
    if (this.mode === 'audio') {
      try {
        wakeContext();
        const node = ctx.createBufferSource();
        node.buffer = getTrack(this.song);
        node.connect(master);
        const when = ctx.currentTime + PRE_ROLL;
        node.start(when, Math.max(0, this.leadIn + t0));
        source = node;
        this.startAt = when - t0;
        return;
      } catch {
        stopSource();
        this.mode = 'perf';
      }
    }
    this.base = performance.now() + PRE_ROLL * 1000 - t0 * 1000;
  },

  // 일시정지: 소리를 멈춘다. 곡 시각은 호출한 쪽(run.t)이 기억한다.
  pause() {
    stopSource();
  },

  // 타격음 켜기·끄기. 끌 때는 음량을 바로 0으로 내려서 나는 중인 소리도 멈춘다. (T02-C27)
  setHitSound(on) {
    sfxOn = on;
    if (sfxGain) sfxGain.gain.setValueAtTime(on ? SFX_VOLUME : 0, ctx.currentTime);
  },

  // 타격음 1번. 실제로 소리를 냈으면 true (꺼져 있거나 소리를 낼 수 없으면 false)
  playHit() {
    if (!sfxOn || this.mode !== 'audio' || !ctx || ctx.state !== 'running') return false;
    try {
      const node = ctx.createBufferSource();
      node.buffer = getHitBuffer();
      node.connect(sfxGain);
      node.onended = () => node.disconnect();
      node.start();
      return true;
    } catch {
      return false;
    }
  },

  // 판 종료·초기화: 소리를 정리한다.
  stop() {
    stopSource();
  },

  // 오디오 시계가 흐르지 않을 때: 곡 시각 t부터 무음 시계로 이어 간다.
  toSilent(t) {
    stopSource();
    this.mode = 'perf';
    this.base = performance.now() - t * 1000;
  },

  // performance 시간축의 시각(ms)에 해당하는 곡 시각(초).
  // 키 입력은 event.timeStamp를 넣어서, 처리 지연과 무관하게 실제 누른 순간으로 판정한다.
  timeAt(perfMs) {
    if (this.mode !== 'audio') return (perfMs - this.base) / 1000;

    // 스피커 출력 위치와 그때의 시각을 얻어서 그 사이를 이어 붙인다.
    if (ctx.getOutputTimestamp) {
      const stamp = ctx.getOutputTimestamp();
      const age = perfMs - stamp.performanceTime;
      if (stamp.performanceTime > 0 && age > -200 && age < 500) {
        return stamp.contextTime + age / 1000 - this.startAt;
      }
    }
    const latency = ctx.outputLatency || ctx.baseLatency || 0;
    return ctx.currentTime - latency - this.startAt;
  },
};
