// 플레이 화면(Canvas) 그리기
// 카드 1 단계: 도형과 글자만 쓴다. 움직이는 효과는 카드 5에서 붙인다.
//
// 노트 위치는 "판정선까지 남은 시간"으로만 정한다. 화면 크기가 바뀌어도
// 노트가 판정선에 닿는 시각은 같다. (T02-C13)

const FONT = '"Pretendard", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

const COLOR = {
  laneA: '#10141d',
  laneB: '#141925',
  laneLine: '#2a3142',
  handLine: '#3b455c',
  judgeLine: '#ffd24a',
  noteA: '#e9edf5',
  noteB: '#5aa9ff',
  cap: '#1b2130',
  capHeld: '#ffd24a',
  capText: '#c9d1e0',
  capTextHeld: '#141925',
  muted: '#7f8aa0',
  progressBg: '#1b2130',
  progress: '#5aa9ff',
};

export const GRADE_STYLE = {
  perfect: { label: 'PERFECT', color: '#ffd24a' },
  great: { label: 'GREAT', color: '#58d68d' },
  good: { label: 'GOOD', color: '#5aa9ff' },
  miss: { label: 'MISS', color: '#ff6b6b' },
};

export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  let W = 1;
  let H = 1;

  // 캔버스 크기를 화면 크기에 맞춘다. 게임 상태는 건드리지 않는다.
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(rect.width));
    H = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function box(x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
    g.fill();
  }

  /**
   * @param {object} view
   * @param {string} view.state 현재 상태
   * @param {object} view.run 현재 판
   * @param {object} view.diff 난이도 설정
   * @param {object} view.song 곡 설정
   * @param {Set<string>} view.held 누르고 있는 키(event.code)
   */
  function draw({ state, run, diff, song, held }) {
    g.clearRect(0, 0, W, H);

    const laneCount = diff.keys.length;
    const laneW = Math.max(24, Math.min(84, Math.floor((W - 24) / laneCount)));
    const fieldW = laneW * laneCount;
    const x0 = Math.round((W - fieldW) / 2);
    const capH = 48;
    const lineY = H - capH - 30;

    // 레인
    for (let i = 0; i < laneCount; i++) {
      g.fillStyle = i % 2 ? COLOR.laneB : COLOR.laneA;
      g.fillRect(x0 + i * laneW, 0, laneW, H);
    }
    g.lineWidth = 1;
    for (let i = 0; i <= laneCount; i++) {
      const x = x0 + i * laneW + 0.5;
      g.strokeStyle = i === laneCount / 2 ? COLOR.handLine : COLOR.laneLine;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }

    // 진행 막대
    const progress = Math.max(0, Math.min(1, run.t / run.songLength));
    g.fillStyle = COLOR.progressBg;
    g.fillRect(x0, 0, fieldW, 4);
    g.fillStyle = COLOR.progress;
    g.fillRect(x0, 0, fieldW * progress, 4);

    // 노트
    const noteH = 16;
    const pxPerSec = lineY / diff.approachSec;
    for (let i = run.firstAlive; i < run.notes.length; i++) {
      const note = run.notes[i];
      if (note.judged) continue;
      const dy = (note.t - run.t) * pxPerSec;
      if (dy > lineY + noteH) break; // 이 뒤의 노트는 아직 화면 위쪽 밖
      const mirror = Math.min(note.lane, laneCount - 1 - note.lane);
      g.fillStyle = mirror % 2 ? COLOR.noteB : COLOR.noteA;
      box(x0 + note.lane * laneW + 4, lineY - dy - noteH / 2, laneW - 8, noteH, 4);
    }

    // 판정선
    g.fillStyle = COLOR.judgeLine;
    g.fillRect(x0, lineY - 2, fieldW, 4);

    // 키 표시 (누르고 있으면 밝게)
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 ${Math.min(20, Math.floor(laneW * 0.42))}px ${FONT}`;
    for (let i = 0; i < laneCount; i++) {
      const down = held.has(diff.keys[i]);
      g.fillStyle = down ? COLOR.capHeld : COLOR.cap;
      box(x0 + i * laneW + 4, lineY + 14, laneW - 8, capH - 6, 6);
      g.fillStyle = down ? COLOR.capTextHeld : COLOR.capText;
      g.fillText(diff.keyLabels[i], x0 + i * laneW + laneW / 2, lineY + 14 + (capH - 6) / 2 + 1);
    }

    if (state === 'ready') return;

    // 예비 박 카운트
    if (run.t < 0) {
      const beatSec = 60 / song.bpm;
      g.fillStyle = COLOR.muted;
      g.font = `700 72px ${FONT}`;
      const count = Math.min(song.leadInBeats, Math.max(1, Math.ceil(-run.t / beatSec)));
      g.fillText(String(count), W / 2, lineY * 0.42);
      return;
    }

    // 최근 판정과 콤보
    if (run.lastJudge) {
      const style = GRADE_STYLE[run.lastJudge.grade];
      g.fillStyle = style.color;
      g.font = `700 34px ${FONT}`;
      g.fillText(style.label, W / 2, lineY * 0.48);
      if (run.combo >= 2) {
        g.fillStyle = COLOR.capText;
        g.font = `600 22px ${FONT}`;
        g.fillText(`${run.combo} COMBO`, W / 2, lineY * 0.48 + 38);
      }
    }
  }

  return { resize, draw };
}
