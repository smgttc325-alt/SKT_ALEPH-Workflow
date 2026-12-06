// 리듬 양성소: 진입점
// 상태 전환, 게임 루프, 화면 갱신을 연결한다.

import { CONFIG } from './config.js';
import { app, persist, createRun, defaultPersist } from './state.js';
import { loadSave, writeSave, readSaveText, writeSaveText } from './save.js';
import { applyHit, sweepMisses, accuracyOf } from './judge.js';
import { transport } from './audio.js';
import { renderSong, canRender } from './synth.js';
import { bindInput } from './input.js';
import { createRenderer } from './render.js';
import * as playlog from './playlog.js';
import { fx, onHit, onMiss, onResult, resultActive, clearFx } from './fx.js';

const $ = (id) => document.getElementById(id);

const STATE_LABEL = {
  ready: '준비',
  playing: '플레이 중',
  paused: '일시정지',
  won: 'CLEAR',
  lost: 'GAME OVER',
};

const PAUSE_REASON = {
  user: '',
  blur: '창이 가려지거나 포커스를 잃어서 자동으로 멈췄습니다.',
  stall: '탭 전환이나 창 가림 등으로 화면 갱신이 끊겨서 자동으로 멈췄습니다.',
};

const held = new Set(); // 지금 누르고 있는 키 (event.code)
const renderer = createRenderer($('field'));

let rafId = 0; // 게임 루프는 항상 하나만 돈다
let lastFrameAt = 0; // 마지막으로 프레임을 처리한 시각(ms)
let lastAdvanceAt = 0; // 곡 시각이 마지막으로 앞으로 간 시각(ms)
let fxRafId = 0; // 결과 연출 그리기 (판이 끝난 뒤 1초 동안만. 게임 루프와 동시에 돌지 않는다)

// 곡 준비 상태: 페이지를 열 때 곡을 한 번 미리 녹음한다.
//   loading  : 녹음 중 (시작 버튼을 잠근다)
//   ready    : 곡 재생 가능
//   fallback : 곡을 만들지 못해 클릭음으로 대신한다
//   none     : 이 브라우저는 소리를 낼 수 없다 (무음으로 진행)
const music = { status: 'loading', renderMs: 0 };

// 이번 접속 기록 (run도 persist도 아니다: 새로고침하면 처음부터). 10분 연속 실행 검사용
const session = { bootAt: performance.now(), rounds: 0 };

// 플레이 기록(카드 3)은 검사 모드에서만 남긴다
let logging = false;

// 저장 상태 (카드 4). status는 save.js loadSave()의 결과
const saveInfo = { status: 'new', problems: [], writeOk: true, showNotice: true };
// 마지막으로 끝난 판의 최고 기록 비교 (결과 화면 표시용)
let lastBest = null; // { prev, best, isNew }

const currentDiff = () => CONFIG.difficulties[app.run.difficulty];

// ───────────────────────── 상태 전환 ─────────────────────────

function selectDifficulty(id) {
  if (app.state !== 'ready' || !CONFIG.difficulties[id]) return;
  const changed = persist.difficulty !== id;
  persist.difficulty = id;
  if (changed) savePersist();
  app.run = createRun(id);
  syncAll();
}

function stepDifficulty(delta) {
  const order = CONFIG.difficultyOrder;
  const next = order.indexOf(persist.difficulty) + delta;
  if (next >= 0 && next < order.length) selectDifficulty(order[next]);
}

// ready → playing. 새 판은 항상 run을 새로 만들어서 시작한다. (T02-C08, C09)
function startGame() {
  if (app.state !== 'ready' || music.status === 'loading') return;
  stopLoop();
  stopResultFx();
  transport.stop();
  app.run = createRun(persist.difficulty);
  session.rounds += 1;
  saveInfo.showNotice = false; // 저장 안내는 첫 판을 시작하면 닫는다
  transport.begin(CONFIG.song);
  setState('playing');
  startLoop();
}

// playing → paused. 곡 시각(run.t)은 그대로 두고 소리와 루프만 멈춘다. (T02-C15)
function pauseGame(reason) {
  if (app.state !== 'playing') return;
  stopLoop();
  transport.pause();
  app.run.pauses += 1;
  app.pauseReason = reason;
  setState('paused');
}

// paused → playing. 멈춘 곡 시각부터 다시 재생하고 기준 시각을 새로 잡는다.
function resumeGame() {
  if (app.state !== 'paused') return;
  transport.playFrom(app.run.t);
  setState('playing');
  startLoop();
}

// playing → won / lost
// CLEAR일 때는 곡의 마지막 울림을 끝까지 들려주고, GAME OVER일 때는 바로 끈다.
// 남은 울림은 다시 시작하거나 준비 화면으로 갈 때 정리된다.
function endGame(result) {
  stopLoop();
  if (result === 'lost') transport.stop();
  if (logging) logRound(result === 'won' ? 'CLEAR' : 'GAME OVER');
  updateBest();
  setState(result);
  startResultFx(result === 'won');
}

// won / lost / paused → ready. 루프와 소리를 정리하고 run을 초기화한다.
function toReady() {
  if (app.state !== 'won' && app.state !== 'lost' && app.state !== 'paused') return;
  if (logging && app.state === 'paused') logRound('중단');
  stopLoop();
  stopResultFx();
  transport.stop();
  app.run = createRun(persist.difficulty);
  setState('ready');
}

// 끝난 판(CLEAR·GAME OVER)의 점수가 그 난이도 최고 점수보다 높으면 바꾸고 저장한다. (T02-C23)
function updateBest() {
  const id = app.run.difficulty;
  const prev = persist.best[id];
  const isNew = app.run.score > prev;
  if (isNew) {
    persist.best[id] = app.run.score;
    savePersist();
  }
  lastBest = { prev, best: persist.best[id], isNew };
}

function savePersist() {
  saveInfo.writeOk = writeSave(persist);
}

function setState(next) {
  app.state = next;
  syncAll();
}

// ───────────────────────── 게임 루프 ─────────────────────────

function startLoop() {
  stopLoop();
  lastFrameAt = performance.now();
  lastAdvanceAt = lastFrameAt;
  rafId = requestAnimationFrame(frame);
}

function stopLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

function frame() {
  rafId = 0;
  if (app.state !== 'playing') return;

  const now = performance.now();
  const run = app.run;

  // 화면 갱신이 오래 끊겼다가 돌아온 경우: 끊기기 전 시각에서 멈춘다.
  // (돌아오자마자 노트가 한꺼번에 Miss 처리되는 일을 막는다: T02-C14)
  if (now - lastFrameAt > CONFIG.loop.stallMs) {
    pauseGame('stall');
    return;
  }
  lastFrameAt = now;

  // 곡 시각 갱신. 뒤로 가지 않게 한다.
  const t = transport.timeAt(now);
  if (t > run.t) {
    run.t = t;
    lastAdvanceAt = now;
  } else if (now - lastAdvanceAt > CONFIG.loop.clockDeadMs) {
    // 오디오 시계가 흐르지 않는다: 무음 시계로 바꿔서 이어 간다.
    transport.toSilent(run.t);
    run.silent = true;
    lastAdvanceAt = now;
  }

  advance(run.t);

  if (app.state === 'playing') {
    syncHud();
    draw();
    rafId = requestAnimationFrame(frame);
  }
}

// 곡 시각 t까지 진행: 놓친 노트 처리와 종료 판단
function advance(t) {
  const run = app.run;
  if (sweepMisses(run, currentDiff(), t)) onMiss(performance.now(), persist.options);
  while (run.firstAlive < run.notes.length && run.notes[run.firstAlive].judged) run.firstAlive += 1;

  if (run.hp <= 0) endGame('lost');
  else if (t >= run.endTime) endGame('won');
}

// ───────────────────────── 입력 ─────────────────────────

// 레인 키 1회 입력. perfMs는 키를 누른 순간(performance 시간축).
function hitLane(lane, perfMs) {
  const run = app.run;
  if (performance.now() - lastFrameAt > CONFIG.loop.stallMs) {
    pauseGame('stall');
    return;
  }
  run.presses += 1;
  const t = transport.timeAt(perfMs);
  if (sweepMisses(run, currentDiff(), t)) onMiss(performance.now(), persist.options);
  if (run.hp <= 0) {
    endGame('lost');
    return;
  }
  const grade = applyHit(run, currentDiff(), lane, t);
  if (grade) onHit(lane, grade, performance.now(), persist.options, transport.playHit()); // 효과 이벤트: 노트를 침 (T02-C26)
}

// 처리한 키면 true (브라우저 기본 동작을 막는다)
function onKeyDown(code, perfMs) {
  const lane = currentDiff().keys.indexOf(code);
  if (lane !== -1) {
    held.add(code);
    if (app.state === 'playing') hitLane(lane, perfMs);
    else draw();
    return true;
  }

  switch (code) {
    case 'Enter':
    case 'NumpadEnter':
      if (app.state === 'ready') startGame();
      else if (app.state === 'won' || app.state === 'lost') toReady();
      else return false;
      return true;
    case 'Escape':
      if (app.state === 'playing') pauseGame('user');
      else if (app.state === 'paused') resumeGame();
      else return false;
      return true;
    case 'KeyR':
      if (app.state === 'paused' || app.state === 'won' || app.state === 'lost') toReady();
      else return false;
      return true;
    case 'KeyM':
      setOption('hitSound', !persist.options.hitSound);
      return true;
    case 'KeyV':
      setOption('reduceMotion', !persist.options.reduceMotion);
      return true;
    case 'ArrowLeft':
    case 'ArrowRight':
      if (app.state !== 'ready') return false;
      stepDifficulty(code === 'ArrowLeft' ? -1 : 1);
      return true;
    default:
      return false;
  }
}

function onKeyUp(code) {
  if (held.delete(code) && app.state !== 'playing') draw();
}

// 창이 가려지거나 포커스를 잃음: 자동 일시정지 (T02-C14)
function onLeave(reason) {
  held.clear();
  if (app.state === 'playing') pauseGame(reason);
  else draw();
}

// ───────────────────────── 화면 갱신 ─────────────────────────

const hud = {
  badge: $('stateBadge'),
  diff: $('hudDiff'),
  score: $('hudScore'),
  combo: $('hudCombo'),
  maxCombo: $('hudMaxCombo'),
  hp: $('hudHp'),
  hpBar: $('hpBar'),
  hpFill: $('hpFill'),
  regen: $('hudRegen'),
  perfect: $('hudPerfect'),
  great: $('hudGreat'),
  good: $('hudGood'),
  miss: $('hudMiss'),
  presses: $('hudPresses'),
  time: $('hudTime'),
  uptime: $('hudUptime'),
  rounds: $('hudRounds'),
  notice: $('hudNotice'),
};

// 값이 바뀐 경우에만 DOM을 건드린다
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function clock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

const kbd = (label) => el('kbd', { text: label });

function draw() {
  renderer.draw({
    state: app.state,
    run: app.run,
    diff: currentDiff(),
    song: CONFIG.song,
    held,
    fx,
    now: performance.now(),
    reduceMotion: persist.options.reduceMotion,
  });
}

function syncHud() {
  const run = app.run;
  const diff = currentDiff();

  setText(hud.diff, `${diff.label} · ${diff.keys.length}키`);
  setText(hud.score, run.score.toLocaleString('ko-KR'));
  setText(hud.combo, String(run.combo));
  setText(hud.maxCombo, String(run.maxCombo));

  const hpText = `${run.hp}%`;
  if (hud.hp.textContent !== hpText) {
    hud.hp.textContent = hpText;
    hud.hpFill.style.width = `${run.hp}%`;
    hud.hpBar.setAttribute('aria-valuenow', String(run.hp));
    hud.hpBar.dataset.level = run.hp <= 30 ? 'low' : run.hp <= 60 ? 'mid' : 'high';
  }

  const regenOn = app.state === 'playing' && run.combo >= diff.regenCombo;
  setText(hud.regen, regenOn ? `회복 중 (콤보 ${diff.regenCombo} 이상)` : `콤보 ${diff.regenCombo} 이상이면 회복`);
  hud.regen.dataset.active = String(regenOn);

  setText(hud.perfect, String(run.counts.perfect));
  setText(hud.great, String(run.counts.great));
  setText(hud.good, String(run.counts.good));
  setText(hud.miss, String(run.counts.miss));
  setText(hud.presses, `${run.presses}회`);
  setText(hud.time, `${clock(Math.min(run.t, run.songLength))} / ${clock(run.songLength)}`);
  syncSession();
  if (logging) {
    const c = fx.counts;
    setText($('fxCounts'), `효과 실행 횟수: 빛줄기 ${c.beam} · 글자 팝업 ${c.popup} · 타격음 ${c.hitSound} · 결과 연출 ${c.result}`);
  }

  let notice = '';
  if (run.silent || music.status === 'none') notice = '오디오를 시작할 수 없어 소리 없이 진행합니다.';
  else if (music.status === 'fallback') notice = '곡을 만들지 못해 박자음으로 진행합니다.';
  setText(hud.notice, notice);
  hud.notice.hidden = !notice;
}

function syncSession() {
  setText(hud.uptime, clock((performance.now() - session.bootAt) / 1000));
  setText(hud.rounds, `${session.rounds}판`);
}

// 상태가 바뀔 때 전체를 맞춘다: 상태 표시, 안내 화면, 현재 판 정보, 캔버스
function syncAll() {
  const state = app.state;
  const run = app.run;

  setText(hud.badge, STATE_LABEL[state]);
  hud.badge.dataset.state = state;

  $('overlay').hidden = state === 'playing';
  $('ovReady').hidden = state !== 'ready';
  $('ovPaused').hidden = state !== 'paused';
  $('ovResult').hidden = state !== 'won' && state !== 'lost';

  if (state === 'ready') {
    const song = CONFIG.song;
    const length = (song.bars * 4 * 60) / song.bpm;
    let status = '';
    if (music.status === 'loading') status = ' · 곡 준비 중…';
    else if (music.status === 'fallback') status = ' · 박자음으로 대체';
    setText($('songInfo'), `곡: ${song.title} · ${song.bpm} BPM · ${clock(length)}${status}`);
    const loading = music.status === 'loading';
    $('btnStart').disabled = loading;
    setText($('btnStartLabel'), loading ? '곡 준비 중…' : '시작');

    for (const button of $('diffButtons').children) {
      button.setAttribute('aria-checked', String(button.dataset.id === persist.difficulty));
      const best = persist.best[button.dataset.id];
      setText(button.querySelector('.best'), best > 0 ? `최고 ${num(best)}` : '최고 기록 없음');
    }
    $('btnBestClear').disabled = CONFIG.difficultyOrder.every((id) => persist.best[id] === 0);
    syncSaveNotice();
    for (const row of document.querySelectorAll('#controls .keys-row')) {
      row.classList.toggle('current', row.dataset.id === persist.difficulty);
    }
    syncLog(); // 고른 난이도의 설정 묶음 표시
  }

  if (state === 'paused') {
    setText($('pauseReason'), PAUSE_REASON[app.pauseReason] || '');
    $('pauseReason').hidden = !PAUSE_REASON[app.pauseReason];
  }

  if (state === 'won' || state === 'lost') {
    const title = $('resultTitle');
    setText(title, STATE_LABEL[state]);
    title.dataset.result = state;
    setText(
      $('resultDesc'),
      state === 'won'
        ? '곡이 끝날 때까지 HP를 지켰습니다.'
        : `HP가 0%가 되었습니다. (${clock(run.t)} 지점)`,
    );
    const rows = [
      ['점수', run.score.toLocaleString('ko-KR')],
      ['정확도', `${accuracyOf(run).toFixed(1)}%`],
      ['최대 콤보', String(run.maxCombo)],
      ['남은 HP', `${run.hp}%`],
      ['Perfect', String(run.counts.perfect)],
      ['Great', String(run.counts.great)],
      ['Good', String(run.counts.good)],
      ['Miss', String(run.counts.miss)],
    ];
    const best = $('resultBest');
    if (lastBest && lastBest.isNew) {
      setText(best, lastBest.prev > 0 ? `최고 기록 갱신! (이전 ${num(lastBest.prev)}점)` : '첫 기록이 저장되었습니다.');
    } else if (lastBest) {
      setText(best, `${currentDiff().label} 최고 기록 ${num(lastBest.best)}점`);
    }
    best.dataset.new = String(Boolean(lastBest && lastBest.isNew));
    $('resultStats').replaceChildren(
      ...rows.map(([name, value]) => el('div', {}, el('dt', { text: name }), el('dd', { text: value }))),
    );
  }

  syncSaveDebug();
  syncHud();
  draw();
}

// 규칙·조작 안내와 난이도 버튼은 CONFIG 값으로 만든다. 설정을 바꾸면 안내도 함께 바뀐다.
function buildStaticUi() {
  const ms = (sec) => Math.round(sec * 1000);
  const order = CONFIG.difficultyOrder.map((id) => [id, CONFIG.difficulties[id]]);
  const perDiff = (fn) => order.map(([, d]) => `${d.label} ${fn(d)}`).join(' · ');
  const { judge, score, hp } = CONFIG;

  const rule = (...parts) => {
    const li = el('li');
    li.append(...parts);
    return li;
  };
  const strong = (text) => el('strong', { text });

  $('rules').replaceChildren(
    rule('노트가 노란 ', strong('판정선'), '에 닿는 순간, 그 줄의 키를 누릅니다.'),
    rule(
      `판정: Perfect ±${ms(judge.perfect)}ms · Great ±${ms(judge.great)}ms · Good ±${ms(judge.good)}ms`,
      ` (${score.perfect} · ${score.great} · ${score.good}점)`,
    ),
    rule('놓치면 ', strong('Miss'), `: 콤보 0, HP 감소 (${perDiff((d) => `−${d.missDamage}%`)})`),
    rule(`콤보가 기준(${perDiff((d) => d.regenCombo)}) 이상이면 Perfect·Great마다 HP +${hp.regenPerHit}%`),
    rule(strong('성공'), ': 곡이 끝날 때까지 HP가 남으면 CLEAR'),
    rule(strong('실패'), ': HP가 0%가 되면 GAME OVER'),
    rule('노트가 없을 때 누른 키는 감점 없음'),
  );

  const keyRows = el('dd');
  for (const [id, d] of order) {
    const row = el('span', { class: 'keys-row', 'data-id': id }, el('span', { class: 'name', text: d.label }));
    d.keyLabels.forEach((label) => row.append(kbd(label)));
    keyRows.append(row);
  }
  const control = (name, ...parts) => {
    const dd = el('dd');
    dd.append(...parts);
    return el('div', {}, el('dt', { text: name }), dd);
  };
  $('controls').replaceChildren(
    el('div', { class: 'lane-keys' }, el('dt', { text: '레인 키 (난이도별)' }), keyRows),
    control('시작', kbd('Enter'), ' 시작 · 다시 하기'),
    control('난이도', kbd('←'), kbd('→'), ' 준비 화면에서'),
    control('일시정지', kbd('Esc'), ' 멈춤 · 계속'),
    control('그만두기', kbd('R'), ' 준비 화면으로'),
  );

  $('diffButtons').replaceChildren(
    ...order.map(([id, d]) =>
      el(
        'button',
        { type: 'button', role: 'radio', 'data-id': id, 'aria-checked': 'false' },
        el('span', { class: 'name', text: d.label }),
        el('span', { class: 'sub', text: `${d.keys.length}키 · ${d.keyLabels.join(' ')}` }),
        el('span', { class: 'best' }),
      ),
    ),
  );
}

// ───────────────────────── 시작 ─────────────────────────

const MUSIC_TIMEOUT_MS = 20000;

// 곡을 한 번 미리 녹음해 둔다. 실패하거나 너무 오래 걸리면 클릭음으로 대신한다.
async function prepareMusic() {
  const song = CONFIG.song;
  if (!transport.available()) {
    music.status = 'none';
  } else if (!canRender()) {
    music.status = 'fallback';
  } else {
    const started = performance.now();
    let timer = 0;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), MUSIC_TIMEOUT_MS);
      });
      const buffer = await Promise.race([renderSong(song), timeout]);
      transport.setMusic(buffer, song);
      music.status = 'ready';
    } catch {
      music.status = 'fallback';
    } finally {
      clearTimeout(timer);
      music.renderMs = Math.round(performance.now() - started);
    }
  }
  if (app.state === 'ready') syncAll();
  else syncHud();
}

// 버튼을 누른 뒤 포커스가 버튼에 남아 있으면 Enter가 두 번 처리될 수 있어서 포커스를 뗀다.
function onClick(node, action) {
  node.addEventListener('click', () => {
    node.blur();
    action();
  });
}

// 검사 도구 (T02-C12): 첫 레인 키를 100ms 간격으로 10번 보내고, 몇 번 반영됐는지 보여 준다.
// 사람이 키를 누를 때와 같은 keydown/keyup 이벤트를 창에 보낸다.
let burstRunning = false;
const lastBurst = { result: null };

function runBurst() {
  const out = $('burstResult');
  if (burstRunning) return;
  if (app.state !== 'playing') {
    out.textContent = '플레이 중에만 검사할 수 있습니다. 게임을 시작한 뒤 눌러 주세요.';
    return;
  }
  burstRunning = true;
  const run = app.run;
  const code = currentDiff().keys[0];
  const hits = () => run.counts.perfect + run.counts.great + run.counts.good;
  const before = { presses: run.presses, hits: hits() };
  const started = performance.now();
  let sent = 0;

  const finish = (aborted) => {
    burstRunning = false;
    const elapsed = Math.round(performance.now() - started);
    const result = { sent, elapsedMs: elapsed, pressesAdded: run.presses - before.presses, hitsAdded: hits() - before.hits, aborted };
    lastBurst.result = result;
    out.textContent = aborted
      ? `중단: 판이 멈추거나 바뀌었습니다. (보낸 입력 ${sent}건)`
      : `보낸 입력 ${sent}건 (${elapsed}ms 동안) → 키 입력 +${result.pressesAdded}회, 그중 판정 +${result.hitsAdded}개`;
  };

  const fire = () => {
    if (app.run !== run || app.state !== 'playing') {
      finish(true);
      return;
    }
    run.usedTool = true; // 이 판은 플레이 기록 통계에서 뺀다
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    sent += 1;
    if (sent < 10) setTimeout(fire, 100);
    else finish(false);
  };
  fire();
}

// 플레이 기록 (T02-C18 ~ C21): 판이 끝나거나 그만둘 때 한 줄씩 남긴다
function logRound(result) {
  playlog.recordRound(app.run, result, accuracyOf(app.run));
  syncLog();
}

const num = (n) => Math.round(n).toLocaleString('ko-KR');

function syncLog() {
  if (!logging) return;
  const fp = playlog.fingerprintOf(persist.difficulty);
  const stats = playlog.batchStats();
  const current = stats.find((s) => s.fp === fp);
  const name = current ? current.name : playlog.batchOf(fp);
  setText(
    $('logCurrent'),
    `지금 설정 = 묶음 ${name} (${current ? current.n : 0}/${playlog.target}판): ${playlog.summaryOf(persist.difficulty)}`,
  );

  $('logBatches').replaceChildren(
    ...stats.map((s) => {
      let text = `${s.name} · ${s.difficulty}: ${s.n}판 · CLEAR ${s.clear} · GAME OVER ${s.over}`;
      if (s.score) text += ` · 점수 중앙값 ${num(s.score.median)} (${num(s.score.min)}~${num(s.score.max)})`;
      if (s.playSec) text += ` · 시간 중앙값 ${clock(s.playSec.median)} (${clock(s.playSec.min)}~${clock(s.playSec.max)})`;
      if (s.overTop) text += ` · GAME OVER 최다 구간 ${s.overTop[0]}(${s.overTop[1]}판)`;
      if (s.excluded) text += ` · 통계 제외 ${s.excluded}판`;
      return el('li', { text, class: s.fp === fp ? 'current' : '' });
    }),
  );

  const last = playlog.last();
  setText(
    $('logLast'),
    last
      ? `마지막 기록: ${last.no}번 ${last.result} · ${num(last.score)}점 · ${clock(last.playSec)}${last.endSection ? ` (${last.endSection})` : ''}${last.usedTool ? ' · 검사 도구 사용(통계 제외)' : ''}`
      : '아직 기록이 없습니다. 판이 끝날 때마다 자동으로 쌓입니다.',
  );
  $('btnLogCsv').disabled = playlog.count() === 0;
  $('btnLogClear').disabled = playlog.count() === 0;
}

function clearLog() {
  const n = playlog.count();
  if (!n) return;
  if (!window.confirm(`플레이 기록 ${n}건을 지웁니다. 되돌릴 수 없습니다.\nCSV를 먼저 내보냈는지 확인하세요.`)) return;
  playlog.clearLog();
  syncLog();
}

// ───────────────────────── 효과와 옵션 (카드 5) ─────────────────────────

// 결과 연출: 판이 끝난 순간 1번 (T02-C26). 움직임 줄이기면 하지 않는다.
function startResultFx(won) {
  stopResultFx();
  if (!onResult(won, performance.now(), persist.options)) return;
  const card = $('ovResult');
  card.classList.remove('fx-pop');
  void card.offsetWidth; // 같은 클래스를 다시 붙여도 애니메이션이 처음부터 돌게 한다
  card.classList.add('fx-pop');
  const tick = () => {
    fxRafId = 0;
    draw();
    if (resultActive(performance.now()) && (app.state === 'won' || app.state === 'lost')) {
      fxRafId = requestAnimationFrame(tick);
    } else {
      fx.result = null;
      draw();
    }
  };
  fxRafId = requestAnimationFrame(tick);
}

// 진행 중인 효과를 모두 멈춘다
function stopResultFx() {
  if (fxRafId) cancelAnimationFrame(fxRafId);
  fxRafId = 0;
  $('ovResult').classList.remove('fx-pop');
  clearFx();
}

const OPTION_INFO = {
  hitSound: { button: 'optHitSound', on: '켜짐', off: '꺼짐' },
  reduceMotion: { button: 'optReduceMotion', on: '켜짐', off: '꺼짐' },
};

// 옵션 바꾸기: 바로 적용하고 저장한다 (T02-C27)
function setOption(name, value) {
  persist.options[name] = value;
  savePersist();
  applyOptions();
}

function applyOptions() {
  const { hitSound, reduceMotion } = persist.options;
  transport.setHitSound(hitSound); // 끄면 나는 중인 타격음도 바로 멈춤
  if (reduceMotion) stopResultFx(); // 켜면 진행 중인 빛줄기·팝업·결과 연출을 바로 멈춤
  document.body.classList.toggle('reduce-motion', reduceMotion);
  for (const [name, info] of Object.entries(OPTION_INFO)) {
    const button = $(info.button);
    const on = persist.options[name];
    button.setAttribute('aria-checked', String(on));
    setText(button.querySelector('.opt-state'), on ? info.on : info.off);
  }
  draw();
}

// ───────────────────────── 저장 (카드 4) ─────────────────────────

const SAVE_NOTICE = {
  empty: () => '저장값이 비어 있어 기본값으로 시작했습니다.',
  corrupt: (p) => `저장값이 손상되어(${p.join(', ')}) 기본값으로 시작했습니다.`,
  repaired: (p) => `저장값 일부(${p.join(', ')})가 잘못되어 그 항목만 기본값으로 바꿨습니다.`,
  unavailable: () => '이 브라우저에서는 기록을 저장할 수 없어 이번 접속 동안만 남습니다.',
};

function syncSaveNotice() {
  const node = $('saveNotice');
  let text = '';
  if (!saveInfo.writeOk || saveInfo.status === 'unavailable') text = SAVE_NOTICE.unavailable();
  else if (saveInfo.showNotice && SAVE_NOTICE[saveInfo.status]) text = SAVE_NOTICE[saveInfo.status](saveInfo.problems);
  setText(node, text);
  node.hidden = !text;
}

// 저장된 최고 기록을 기본값으로 되돌린다. 마지막 난이도는 그대로 둔다.
function clearBest() {
  if (app.state !== 'ready') return;
  if (!window.confirm('난이도별 최고 점수를 모두 지웁니다. 되돌릴 수 없습니다.')) return;
  persist.best = defaultPersist().best;
  savePersist();
  syncAll();
}

// 검사 도구: 다음 새로고침 때 불러올 저장값을 일부러 만든다
const SAVE_SAMPLES = {
  none: { text: null, label: '저장값 없음(처음 접속)' },
  empty: { text: '', label: '빈 저장값' },
  broken: { text: '{"v":1,"difficulty":"normal","best":{"easy":92', label: '깨진 JSON' },
  partial: {
    text: '{"v":1,"difficulty":"insane","best":{"easy":9240,"normal":"15680","hard":-5}}',
    label: '일부 손상(난이도 이름, Normal·Hard 점수)',
  },
  normal: { text: '{"v":1,"difficulty":"normal","best":{"easy":9240,"normal":15680,"hard":2510}}', label: '정상 예시' },
};

const STATUS_LABEL = {
  ok: '정상 저장값을 불러옴',
  new: '저장값 없음 → 기본값',
  empty: '빈 저장값 → 기본값',
  corrupt: '손상된 저장값 → 기본값',
  repaired: '일부 손상 → 그 항목만 기본값',
  unavailable: '저장소를 쓸 수 없음 → 기본값(메모리만)',
};

function syncSaveDebug(message) {
  if (!logging) return;
  const problems = saveInfo.problems.length ? ` (${saveInfo.problems.join(', ')})` : '';
  setText($('saveStatus'), `이번 접속 불러오기: ${STATUS_LABEL[saveInfo.status]}${problems}`);
  setText($('saveRaw'), `지금 저장값: ${readSaveText()}`);
  if (message !== undefined) setText($('saveOut'), message);
}

function plantSave(kind) {
  const sample = SAVE_SAMPLES[kind];
  const ok = writeSaveText(sample.text);
  syncSaveDebug(
    ok
      ? `"${sample.label}"을 넣었습니다. 새로고침(F5)하면 이 저장값으로 시작합니다. 그 전에 난이도를 바꾸거나 판을 끝내면 덮어씁니다.`
      : '저장소를 쓸 수 없어 넣지 못했습니다.',
  );
}

function boot() {
  buildStaticUi();

  // 보존 값 불러오기: 어떤 저장값이 와도 쓸 수 있는 값으로 시작한다 (T02-C24, C25)
  const loaded = loadSave();
  Object.assign(persist, loaded.data);
  saveInfo.status = loaded.status;
  saveInfo.problems = loaded.problems;
  if (['empty', 'corrupt', 'repaired'].includes(loaded.status)) savePersist(); // 고친 값을 바로 다시 저장

  app.run = createRun(persist.difficulty);

  // 리스너는 여기서 한 번만 등록한다 (재시작 때 다시 등록하지 않음)
  bindInput({ onKeyDown, onKeyUp, onLeave });
  onClick($('btnStart'), startGame);
  onClick($('btnResume'), resumeGame);
  onClick($('btnQuit'), toReady);
  onClick($('btnAgain'), toReady);
  onClick($('btnBestClear'), clearBest);
  onClick($('optHitSound'), () => setOption('hitSound', !persist.options.hitSound));
  onClick($('optReduceMotion'), () => setOption('reduceMotion', !persist.options.reduceMotion));
  for (const button of $('diffButtons').children) {
    onClick(button, () => selectDifficulty(button.dataset.id));
  }

  // 창 크기가 바뀌면 캔버스 크기만 다시 맞춘다. 게임 상태는 그대로다. (T02-C13)
  const refit = () => {
    renderer.resize();
    draw();
  };
  if (window.ResizeObserver) new ResizeObserver(refit).observe($('field'));
  window.addEventListener('resize', refit);

  renderer.resize();
  applyOptions();
  syncAll();
  prepareMusic();

  // 접속 후 시간 표시: 1초마다 (타이머는 여기서 한 번만 만든다)
  setInterval(syncSession, 1000);

  // 검사용 창구: 로컬 실행이거나 주소에 ?debug 가 있을 때만 연다.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (local || new URLSearchParams(location.search).has('debug')) {
    $('debugTools').hidden = false;
    onClick($('btnBurst'), runBurst);
    logging = true;
    playlog.initPlaylog();
    onClick($('btnLogCsv'), () => playlog.downloadCsv());
    onClick($('btnLogClear'), clearLog);
    syncLog();
    for (const button of document.querySelectorAll('[data-save-sample]')) {
      onClick(button, () => plantSave(button.dataset.saveSample));
    }
    syncSaveDebug();
    window.__rhythm = {
      lastBurst,
      session,
      CONFIG,
      app,
      persist,
      saveInfo,
      readSaveText,
      fx,
      transport,
      music,
      songTime: () => transport.timeAt(performance.now()),
      snapshot() {
        const r = app.run;
        return {
          state: app.state,
          difficulty: r.difficulty,
          t: r.t,
          score: r.score,
          combo: r.combo,
          maxCombo: r.maxCombo,
          hp: r.hp,
          counts: { ...r.counts },
          presses: r.presses,
          notes: r.notes.length,
          clock: transport.mode,
          music: music.status,
          playingMusic: transport.usingMusic(),
          loopRunning: rafId !== 0,
          fxLoopRunning: fxRafId !== 0,
        };
      },
    };
  }
}

boot();
