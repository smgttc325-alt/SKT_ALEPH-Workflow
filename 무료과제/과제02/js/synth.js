// 곡 합성: song.js의 이벤트 목록을 실제 소리로 만든다.
//
// 브라우저의 OfflineAudioContext로 곡 전체를 페이지를 열 때 한 번 미리 녹음해 두고,
// 플레이할 때는 그 녹음을 재생한다. 플레이 중에는 합성 부담이 없고,
// 재생 위치가 곧 게임 시계라서 노트와 소리가 어긋나지 않는다.
// 외부 음원 파일을 쓰지 않으므로 저작권 문제가 없다.

import { buildSong } from './song.js';

const SAMPLE_RATE = 44100;
const RENDER_TAIL = 2.5; // 소리가 잦아드는 데 주는 여유 시간(초). 메아리와 잔향이 이 안에 끝난다
const CHUNK_BARS = 2; // 곡을 이 마디 수씩 나눠 녹음한다

const mtof = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const OfflineContextClass = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;

export function canRender() {
  return Boolean(OfflineContextClass());
}

/**
 * 곡 전체를 녹음한 AudioBuffer를 돌려준다. 맨 앞에 예비 박이 들어 있다.
 *
 * 브라우저는 한 번의 녹음 안에서 만든 소리 부품이 많아질수록 급격히 느려진다
 * (32마디를 한 번에 녹음하면 10초가량). 그래서 4마디씩 나눠 동시에 녹음한 뒤
 * 제자리에 겹쳐 붙인다. 각 조각은 뒤에 여유를 두어 끝 울림이 잘리지 않는다.
 *
 * @param {object} song CONFIG.song
 * @param {{only?: string[]}} [options] only: 이 악기만 녹음 (음량 점검용, 음량 보정 없음)
 */
export async function renderSong(song, options = {}) {
  const OfflineContext = OfflineContextClass();
  if (!OfflineContext) throw new Error('OfflineAudioContext unavailable');

  const beat = 60 / song.bpm;
  const stepSec = beat / 4;
  const leadIn = song.leadInBeats * beat;
  const duration = leadIn + song.bars * 4 * beat + Math.max(song.tailSec, RENDER_TAIL);
  const totalFrames = Math.ceil(duration * SAMPLE_RATE);
  const only = options.only ? new Set(options.only) : null;
  const { events, endStep } = buildSong(song);

  // 이벤트를 4마디 조각으로 나눈다. 예비 박은 첫 조각, 마무리 박은 마지막 조각에 넣는다.
  const chunkSteps = CHUNK_BARS * 16;
  const chunkCount = Math.max(1, Math.ceil(endStep / chunkSteps));
  const chunks = Array.from({ length: chunkCount }, () => []);
  for (const event of events) {
    if (only && !only.has(event.layer)) continue;
    const index = Math.min(chunkCount - 1, Math.max(0, Math.floor(event.step / chunkSteps)));
    chunks[index].push(event);
  }

  const parts = await Promise.all(
    chunks.map(async (list, index) => {
      if (!list.length) return null;
      // 조각의 시작 시각(초): 첫 조각은 예비 박을 포함해 0초부터
      const start = index === 0 ? 0 : leadIn + index * chunkSteps * stepSec;
      let end = 0;
      for (const e of list) end = Math.max(end, leadIn + (e.step + (e.len || 0)) * stepSec);
      const frames = Math.min(totalFrames, Math.ceil((end - start + RENDER_TAIL) * SAMPLE_RATE));
      const ctx = new OfflineContext(2, frames, SAMPLE_RATE);
      const kit = createKit(ctx, beat);
      for (const e of list) {
        const play = kit[e.layer];
        if (play) play(leadIn + e.step * stepSec - start, e, (e.len || 0) * stepSec);
      }
      return { offset: Math.round(start * SAMPLE_RATE), buffer: await startRendering(ctx) };
    }),
  );

  const output = new OfflineContext(2, 1, SAMPLE_RATE).createBuffer(2, totalFrames, SAMPLE_RATE);
  for (let c = 0; c < 2; c++) {
    const target = output.getChannelData(c);
    for (const part of parts) {
      if (!part) continue;
      const source = part.buffer.getChannelData(c);
      const length = Math.min(source.length, totalFrames - part.offset);
      for (let i = 0; i < length; i++) target[part.offset + i] += source[i];
    }
  }

  if (!only) master(output);
  return output;
}

function startRendering(ctx) {
  return new Promise((resolve, reject) => {
    ctx.oncomplete = (event) => resolve(event.renderedBuffer);
    try {
      const result = ctx.startRendering();
      if (result && result.then) result.then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

// 마스터링: 가장 큰 소리를 기준으로 음량을 맞추고, 튀는 소리를 부드럽게 눌러
// 전체가 고르게 들리게 한 뒤 최대 0.9로 맞춘다.
const DRIVE = 1.8;
const PEAK = 0.9;

function master(buffer) {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  if (peak < 1e-6) return;
  const pre = DRIVE / peak;
  const post = PEAK / Math.tanh(DRIVE);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i] * pre) * post;
  }
}

// 악기 모음
function createKit(ctx, beat) {
  const gainNode = (value) => {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  };
  const filter = (type, frequency, q = 0.7) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const panner = (pan) => {
    if (!ctx.createStereoPanner) return gainNode(1);
    const node = ctx.createStereoPanner();
    node.pan.value = pan;
    return node;
  };
  const osc = (type, frequency, detune = 0) => {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.detune.value = detune;
    return node;
  };
  // 노드를 순서대로 연결하고 첫 노드를 돌려준다
  const chain = (...nodes) => {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return nodes[0];
  };

  // 짧게 튀었다가 사라지는 음량 곡선
  const hit = (param, t, peak, decay, attack = 0.002) => {
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  // 눌렀다 떼는 음 (attack → decay → sustain → release)
  const adsr = (param, t, end, peak, sustain, attack, decay, release) => {
    const floor = Math.max(0.0001, sustain);
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + attack);
    param.exponentialRampToValueAtTime(floor, Math.min(end, t + attack + decay));
    param.setValueAtTime(floor, end);
    param.exponentialRampToValueAtTime(0.0001, end + release);
  };

  // 잡음 (드럼용). 고정 시드라서 매번 같은 소리
  const noise = ctx.createBuffer(1, SAMPLE_RATE * 2, SAMPLE_RATE);
  const noiseData = noise.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < noiseData.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noiseData[i] = seed / 2147483648 - 1;
  }
  let noiseOffset = 0;
  const noiseSource = () => {
    const node = ctx.createBufferSource();
    node.buffer = noise;
    node.loop = true;
    return node;
  };
  const nextOffset = () => {
    noiseOffset = (noiseOffset + 0.37) % 1.5;
    return noiseOffset;
  };

  // 출력 (음량 다듬기는 조각을 합친 뒤 master()에서 한 번에 한다)
  const out = gainNode(1);
  out.connect(ctx.destination);

  // 템포에 맞춘 메아리 (점8분음표 간격)
  const echo = ctx.createDelay(2);
  echo.delayTime.value = beat * 0.75;
  const echoTone = filter('lowpass', 2400);
  chain(echo, echoTone, gainNode(0.3), echo);
  chain(echoTone, gainNode(0.25), out);

  // 악기별 음량 (곡을 악기별로 따로 녹음해 음량을 재고 맞춘 값)
  const drums = chain(gainNode(0.9), out);
  const hats = chain(filter('highpass', 7000), panner(0.25), gainNode(1.0), out);
  const bassBus = chain(gainNode(0.18), out);
  const leadBus = chain(gainNode(0.38), filter('lowpass', 4200), out);
  leadBus.connect(echo);
  const arpBus = chain(gainNode(0.5), filter('lowpass', 3000), panner(-0.3), out);
  arpBus.connect(echo);
  const padBus = chain(gainNode(0.1), filter('lowpass', 1600), out);

  return {
    // 예비 박: 나무 막대 소리
    count(t, e) {
      const tone = osc('triangle', e.accent ? 1760 : 1320);
      const g = gainNode(0);
      hit(g.gain, t, 0.5, 0.06, 0.001);
      chain(tone, g, drums);
      tone.start(t);
      tone.stop(t + 0.1);
    },

    kick(t, e) {
      const v = e.vel ?? 1;
      const body = osc('sine', 150);
      body.frequency.setValueAtTime(150, t);
      body.frequency.exponentialRampToValueAtTime(45, t + 0.13);
      const g = gainNode(0);
      hit(g.gain, t, v, 0.4);
      chain(body, g, drums);
      body.start(t);
      body.stop(t + 0.45);
    },

    snare(t, e) {
      const v = e.vel ?? 1;
      const rattle = noiseSource();
      const ng = gainNode(0);
      hit(ng.gain, t, 1.5 * v, 0.18, 0.001);
      chain(rattle, filter('bandpass', 2200, 0.5), ng, drums);
      rattle.start(t, nextOffset());
      rattle.stop(t + 0.25);

      const body = osc('triangle', 210);
      body.frequency.setValueAtTime(210, t);
      body.frequency.exponentialRampToValueAtTime(150, t + 0.08);
      const bg = gainNode(0);
      hit(bg.gain, t, 1.0 * v, 0.09);
      chain(body, bg, drums);
      body.start(t);
      body.stop(t + 0.15);
    },

    hat(t, e) {
      const decay = e.open ? 0.28 : 0.045;
      const src = noiseSource();
      const g = gainNode(0);
      hit(g.gain, t, e.vel ?? 0.4, decay, 0.001);
      chain(src, g, hats);
      src.start(t, nextOffset());
      src.stop(t + decay + 0.05);
    },

    crash(t) {
      const src = noiseSource();
      const g = gainNode(0);
      hit(g.gain, t, 0.3, 1.8);
      chain(src, filter('highpass', 3500), g, drums);
      src.start(t, nextOffset());
      src.stop(t + 2);
    },

    bass(t, e, dur) {
      const v = e.vel ?? 1;
      const end = t + Math.max(0.08, dur - 0.02);
      const f = mtof(e.midi);
      const tone = filter('lowpass', 1600, 5);
      tone.frequency.setValueAtTime(1600, t);
      tone.frequency.exponentialRampToValueAtTime(320, t + 0.18);
      const g = gainNode(0);
      adsr(g.gain, t, end, 0.7 * v, 0.45 * v, 0.006, 0.12, 0.05);
      chain(tone, g, bassBus);
      for (const o of [osc('sawtooth', f), osc('sine', f)]) {
        o.connect(tone);
        o.start(t);
        o.stop(end + 0.08);
      }
    },

    lead(t, e, dur) {
      const v = e.vel ?? 1;
      const end = t + Math.max(0.08, dur - 0.03);
      const f = mtof(e.midi);
      const g = gainNode(0);
      adsr(g.gain, t, end, 0.5 * v, 0.32 * v, 0.01, 0.12, 0.1);
      g.connect(leadBus);
      for (const o of [osc('square', f), osc('sawtooth', f, 7)]) {
        o.connect(g);
        o.start(t);
        o.stop(end + 0.15);
      }
    },

    arp(t, e) {
      const v = e.vel ?? 0.5;
      const f = mtof(e.midi);
      const g = gainNode(0);
      hit(g.gain, t, v, 0.22);
      g.connect(arpBus);
      for (const o of [osc('triangle', f), osc('square', f * 2)]) {
        o.connect(g);
        o.start(t);
        o.stop(t + 0.3);
      }
    },

    pad(t, e, dur) {
      const v = e.vel ?? 1;
      const end = t + dur;
      e.tones.forEach((midi, i) => {
        const g = gainNode(0);
        adsr(g.gain, t, end, v, 0.8 * v, 0.25, 0.3, 0.5);
        chain(g, panner((i - 1) * 0.4), padBus);
        for (const detune of [-7, 7]) {
          const o = osc('sawtooth', mtof(midi), detune);
          o.connect(g);
          o.start(t);
          o.stop(end + 0.55);
        }
      });
    },

    // 고조 구간의 상승하는 바람 소리
    riser(t, e, dur) {
      const src = noiseSource();
      const band = filter('bandpass', 300, 3);
      band.frequency.setValueAtTime(300, t);
      band.frequency.exponentialRampToValueAtTime(7000, t + dur);
      const g = gainNode(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + dur);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
      chain(src, band, g, drums);
      src.start(t, nextOffset());
      src.stop(t + dur + 0.1);
    },
  };
}
