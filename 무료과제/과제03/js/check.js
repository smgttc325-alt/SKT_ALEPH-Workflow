// 카드 2 대조 검사 패널. 주소 끝에 ?check를 붙이면 열린다.
// 미리보기 캔버스와 "PNG로 내려받기"가 만드는 파일(같은 exportPng 함수)을 비교한다.
//  - 출력 픽셀 크기: 선언값 / 미리보기 / 파일
//  - 이미지 잘림: 원본에서 보이는 구간(계산값)과 전체 픽셀 비교
//  - 문구 위치: 문구 색 픽셀의 경계 상자 (문구 없이 그린 그림과 비교해서 찾음)
//  - 줄바꿈: 문구 픽셀을 가로줄 단위로 묶은 줄 수와 각 줄의 위·아래 위치
// 로컬 서버(localhost)에서는 비교 이미지와 파일을 evidence/card2/에 저장할 수 있다.

import { renderScene, layoutText } from './render.js';
import { OUTPUT_SIZES } from './state.js';

const TEST_TEXT =
  '가장자리·줄바꿈 검사: 이 문장은 출력 폭의 84% 안에서 여러 줄로 나뉘고, 미리보기와 저장 파일에서 같은 자리에서 끊겨야 합니다.';
const GRID_URL = 'samples/crop-grid.png';

// 비율마다 정렬과 위치를 다르게 해서 왼쪽·가운데·오른쪽 가장자리를 모두 본다.
const PRESETS = {
  '1:1': { content: TEST_TEXT, align: 'left', x: 8, y: 80, size: 56, color: '#ffffff', weight: 700, shadow: true },
  '4:5': { content: TEST_TEXT, align: 'center', x: 50, y: 50, size: 60, color: '#ffd166', weight: 700, shadow: true },
  '9:16': { content: TEST_TEXT, align: 'right', x: 92, y: 20, size: 64, color: '#ffffff', weight: 700, shadow: true },
};

export const IS_LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function pixelsOf(source, w, h) {
  const c = makeCanvas(w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(source, 0, 0);
  return x.getImageData(0, 0, w, h).data;
}

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

// 문구 없이 그린 그림과 비교해 바뀐 픽셀 중 문구 색에 가까운 픽셀만 문구로 본다 (그림자는 제외).
export function textMask(data, base, color, w, h) {
  const [cr, cg, cb] = hexToRgb(color);
  const mask = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const changed = Math.max(Math.abs(data[i] - base[i]), Math.abs(data[i + 1] - base[i + 1]), Math.abs(data[i + 2] - base[i + 2])) > 30;
    const near = Math.abs(data[i] - cr) + Math.abs(data[i + 1] - cg) + Math.abs(data[i + 2] - cb) < 90;
    if (changed && near) mask[p] = 1;
  }
  return mask;
}

export function measureMask(mask, w, h, size) {
  let left = w, right = -1, top = h, bottom = -1;
  const rowHas = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      rowHas[y] = 1;
      if (x < left) left = x;
      if (x > right) right = x;
    }
    if (rowHas[y]) {
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return { box: null, lines: [] };
  const minGap = Math.max(3, Math.round(size * 0.12));
  const lines = [];
  let start = -1, lastRow = -1;
  for (let y = 0; y < h; y++) {
    if (!rowHas[y]) continue;
    if (start < 0) start = y;
    else if (y - lastRow > minGap) {
      lines.push({ top: start, bottom: lastRow });
      start = y;
    }
    lastRow = y;
  }
  lines.push({ top: start, bottom: lastRow });
  return { box: { left, top, right, bottom }, lines };
}

export function cropOf(state, W, H) {
  if (!state.image) return null;
  const { width: iw, height: ih } = state.image;
  const scale = Math.max(W / iw, H / ih);
  const vw = W / scale;
  const vh = H / scale;
  const x0 = (iw - vw) / 2;
  const y0 = (ih - vh) / 2;
  return { iw, ih, x0: Math.round(x0), x1: Math.round(x0 + vw), y0: Math.round(y0), y1: Math.round(y0 + vh) };
}

const close = (a, b, tol = 1) => Math.abs(a - b) <= tol;
export const sameBox = (a, b) => !!a && !!b && close(a.left, b.left) && close(a.top, b.top) && close(a.right, b.right) && close(a.bottom, b.bottom);
export const sameLines = (a, b) => a.length === b.length && a.every((l, i) => close(l.top, b[i].top) && close(l.bottom, b[i].bottom));

export async function compareCurrent(api) {
  const { state, preview } = api;
  const declared = OUTPUT_SIZES[state.ratio];
  const { blob } = await api.exportPng(); // "PNG로 내려받기"와 같은 함수. 미리보기도 이때 다시 그려진다.
  const W = preview.width;
  const H = preview.height;
  const previewData = preview.getContext('2d').getImageData(0, 0, W, H).data;

  const file = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const fileData = pixelsOf(file, file.width, file.height);

  const baseCanvas = makeCanvas(W, H);
  renderScene(baseCanvas.getContext('2d'), { ...state, text: { ...state.text, content: '' } }, W, H);
  const base = baseCanvas.getContext('2d').getImageData(0, 0, W, H).data;

  const sizeOk = W === declared.width && H === declared.height && file.width === W && file.height === H;
  let diffChannels = 0;
  let maxDiff = 0;
  if (sizeOk) {
    for (let i = 0; i < previewData.length; i++) {
      const d = Math.abs(previewData[i] - fileData[i]);
      if (d) {
        diffChannels++;
        if (d > maxDiff) maxDiff = d;
      }
    }
  }

  const mp = measureMask(textMask(previewData, base, state.text.color, W, H), W, H, state.text.size);
  const mf = sizeOk ? measureMask(textMask(fileData, base, state.text.color, W, H), W, H, state.text.size) : { box: null, lines: [] };
  const expectedLines = layoutText(makeCanvas(W, H).getContext('2d'), state.text, W, H).lines;

  const result = {
    ratio: state.ratio,
    declared: [declared.width, declared.height],
    preview: [W, H],
    file: [file.width, file.height],
    fileBytes: blob.size,
    crop: cropOf(state, W, H),
    textPreview: mp.box,
    textFile: mf.box,
    linesPreview: mp.lines,
    linesFile: mf.lines,
    expectedLines: expectedLines.length,
    lineTexts: expectedLines,
    diffChannels,
    maxDiff,
  };
  result.checks = {
    size: sizeOk,
    crop: sizeOk && maxDiff === 0,
    position: sameBox(mp.box, mf.box),
    wrap: sameLines(mp.lines, mf.lines) && mp.lines.length === expectedLines.length,
  };
  result.pass = Object.values(result.checks).every(Boolean);
  file.close?.();
  return { result, blob };
}

// [미리보기 | 저장 파일 | 차이] 비교 이미지.
// opts(카드 3에서 씀): title, notes(아래 설명 줄), panelHeight, minWidth, inkBoxes(줄마다 글자 잉크 범위, 미리보기 칸에 노란 점선)
export async function compositeImage(api, result, blob, opts = {}) {
  const { preview } = api;
  const W = preview.width;
  const H = preview.height;
  const ph = opts.panelHeight ?? 640;
  const s = ph / H;
  const pw = Math.round(W * s);
  const gap = 24;
  const top = 70;
  const noteCount = opts.notes ? opts.notes.length : 3;
  const foot = Math.max(118, 40 + noteCount * 26);
  const c = makeCanvas(Math.max(gap + (pw + gap) * 3, opts.minWidth ?? 0), top + ph + foot);
  const x = c.getContext('2d');
  x.fillStyle = '#f4f1ec';
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#22201c';
  x.font = '700 24px Pretendard, sans-serif';
  x.fillText(opts.title ?? `비율 ${result.ratio} · 출력 ${W}×${H}px · ${result.pass ? 'PASS' : 'FAIL'}`, gap, 32);
  x.font = '400 17px Pretendard, sans-serif';
  const panelsX = [gap, gap * 2 + pw, gap * 3 + pw * 2];
  ['미리보기 캔버스', 'PNG로 내려받기 파일', `차이 (다른 채널 ${result.diffChannels}개)`].forEach((t, i) => x.fillText(t, panelsX[i], 58));

  const file = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  x.imageSmoothingQuality = 'high';
  x.drawImage(preview, panelsX[0], top, pw, ph);
  x.drawImage(file, panelsX[1], top, pw, ph);

  // 차이: 같으면 어둡게, 다르면 빨갛게
  const a = preview.getContext('2d').getImageData(0, 0, W, H).data;
  const b = pixelsOf(file, W, H);
  const d = new ImageData(W, H);
  for (let i = 0; i < a.length; i += 4) {
    const diff = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    const g = Math.round((a[i] + a[i + 1] + a[i + 2]) / 12);
    d.data[i] = diff ? 255 : g;
    d.data[i + 1] = diff ? 0 : g;
    d.data[i + 2] = diff ? 0 : g;
    d.data[i + 3] = 255;
  }
  const dc = makeCanvas(W, H);
  dc.getContext('2d').putImageData(d, 0, 0);
  x.drawImage(dc, panelsX[2], top, pw, ph);
  file.close?.();

  // 문구 경계 상자(하늘색)와 줄 위·아래(분홍)
  const overlay = (ox, box, lines) => {
    if (!box) return;
    x.strokeStyle = '#00b4d8';
    x.lineWidth = 2;
    x.strokeRect(ox + box.left * s, top + box.top * s, (box.right - box.left) * s, (box.bottom - box.top) * s);
    x.strokeStyle = '#ff4fa3';
    x.lineWidth = 1;
    for (const l of lines) {
      for (const yy of [l.top, l.bottom]) {
        x.beginPath();
        x.moveTo(ox, top + yy * s + 0.5);
        x.lineTo(ox + pw, top + yy * s + 0.5);
        x.stroke();
      }
    }
  };
  overlay(panelsX[0], result.textPreview, result.linesPreview);
  overlay(panelsX[1], result.textFile, result.linesFile);

  // 줄마다 글자 잉크 범위(노란 점선). 카드 밖으로 나간 쪽은 칸 가장자리에 빨간 띠를 그린다.
  if (opts.inkBoxes) {
    const ox = panelsX[0];
    x.save();
    x.beginPath();
    x.rect(ox, top, pw, ph);
    x.clip();
    x.strokeStyle = '#ffd60a';
    x.lineWidth = 1.5;
    x.setLineDash([5, 4]);
    for (const b of opts.inkBoxes) x.strokeRect(ox + b.left * s, top + b.top * s, (b.right - b.left) * s, (b.bottom - b.top) * s);
    x.restore();
    const out = opts.outside;
    if (out) {
      x.fillStyle = '#e63946';
      if (out.left) x.fillRect(ox - 6, top, 6, ph);
      if (out.right) x.fillRect(ox + pw, top, 6, ph);
      if (out.top) x.fillRect(ox, top - 6, pw, 6);
      if (out.bottom) x.fillRect(ox, top + ph, pw, 6);
    }
  }

  x.fillStyle = '#22201c';
  x.font = '400 16px Pretendard, sans-serif';
  const box = (bx) => (bx ? `(${bx.left},${bx.top})–(${bx.right},${bx.bottom})` : '없음');
  const crop = result.crop ? `원본 ${result.crop.iw}×${result.crop.ih} 중 x ${result.crop.x0}~${result.crop.x1}, y ${result.crop.y0}~${result.crop.y1} 표시` : '이미지 없음';
  const lines = opts.notes ?? [
    `이미지 잘림: ${crop} · 픽셀 최대 차이 ${result.maxDiff}`,
    `문구 영역: 미리보기 ${box(result.textPreview)} / 파일 ${box(result.textFile)}`,
    `줄바꿈: 미리보기 ${result.linesPreview.length}줄 / 파일 ${result.linesFile.length}줄 / 배치 계산 ${result.expectedLines}줄 · 하늘색 = 문구 경계, 분홍 = 각 줄의 위·아래`,
  ];
  lines.forEach((t, i) => x.fillText(t, gap, top + ph + 32 + i * 26));
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

export async function save(path, body) {
  const res = await fetch(`/__save/${path}`, { method: 'PUT', body });
  if (!res.ok) throw new Error(`${path} 저장 실패 (${res.status})`);
}

function describe(r) {
  const box = (b) => (b ? `${b.left},${b.top}–${b.right},${b.bottom}` : '없음');
  return [
    r.ratio,
    `${r.declared.join('×')} / ${r.preview.join('×')} / ${r.file.join('×')}`,
    r.crop ? `x ${r.crop.x0}~${r.crop.x1}, y ${r.crop.y0}~${r.crop.y1}` : '이미지 없음',
    `${box(r.textPreview)} / ${box(r.textFile)}`,
    `${r.linesPreview.length} / ${r.linesFile.length} (계산 ${r.expectedLines})`,
    `${r.diffChannels} (최대 ${r.maxDiff})`,
    r.pass ? 'PASS' : 'FAIL',
  ];
}

export function mountCheckPanel(api) {
  const panel = document.createElement('aside');
  panel.className = 'check-panel';
  panel.innerHTML = `
    <div class="check-head">
      <strong>대조 검사</strong>
      <button type="button" class="btn ghost small" data-act="toggle">접기</button>
    </div>
    <div class="check-body">
      <p class="hint">"PNG로 내려받기"와 같은 함수로 파일을 만들어 미리보기 캔버스와 비교합니다. 세 비율 검사와 극단 입력 12건은 지금 편집 내용을 검사용 이미지·문구로 바꿉니다.</p>
      <div class="check-actions">
        <button type="button" class="btn small" data-act="current">지금 화면 대조</button>
        <button type="button" class="btn primary small" data-act="all">세 비율 검사</button>
        <button type="button" class="btn primary small" data-act="edge">극단 입력 12건</button>
      </div>
      <div class="check-actions ${IS_LOCAL ? '' : 'hidden'}">
        <label class="check"><input type="checkbox" data-act="save" ${IS_LOCAL ? 'checked' : ''}> evidence에 저장</label>
        <label class="check">12건 저장 폴더
          <select data-act="phase"><option value="before">card3/before (수정 전)</option><option value="after">card3/after (수정 후)</option></select>
        </label>
      </div>
      <table class="check-table">
        <thead><tr><th>비율</th><th>크기 선언/미리보기/파일</th><th>원본 표시 구간</th><th>문구 영역 미리보기/파일</th><th>줄 수</th><th>픽셀 차이</th><th>판정</th></tr></thead>
        <tbody></tbody>
      </table>
      <p class="check-log hint" role="status"></p>
    </div>`;
  document.body.append(panel);

  const tbody = panel.querySelector('tbody');
  const log = panel.querySelector('.check-log');
  const saveBox = panel.querySelector('[data-act="save"]');
  const results = [];
  window.__checkResults = results;

  const addRow = (r) => {
    const tr = document.createElement('tr');
    tr.className = r.pass ? 'pass' : 'fail';
    for (const v of describe(r)) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.append(td);
    }
    tbody.append(tr);
  };

  async function runOne(label) {
    const { result, blob } = await compareCurrent(api);
    results.push(result);
    addRow(result);
    if (IS_LOCAL && saveBox.checked) {
      const slug = `${label}${result.ratio.replace(':', 'x')}`;
      await save(`evidence/card2/${slug}-download.png`, blob);
      await save(`evidence/card2/${slug}-compare.png`, await compositeImage(api, result, blob));
    }
    return result;
  }

  panel.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'toggle') {
      panel.classList.toggle('collapsed');
      e.target.textContent = panel.classList.contains('collapsed') ? '펼치기' : '접기';
      return;
    }
    if (act !== 'current' && act !== 'all' && act !== 'edge') return;
    const buttons = panel.querySelectorAll('button[data-act="current"], button[data-act="all"], button[data-act="edge"]');
    buttons.forEach((b) => (b.disabled = true));
    try {
      if (act === 'edge') {
        const { runEdgeCases } = await import('./edge-check.js');
        const phase = panel.querySelector('[data-act="phase"]').value;
        const out = await runEdgeCases(api, {
          saveDir: IS_LOCAL && saveBox.checked ? `evidence/card3/${phase}` : null,
          onProgress: (t) => (log.textContent = t),
          host: panel.querySelector('.check-body'),
        });
        log.textContent = `극단 입력 12건 완료: ${out.passed}/12 PASS${out.saved ? ` · ${out.saved}에 저장함` : ''}`;
      } else if (act === 'current') {
        const r = await runOne('current-');
        log.textContent = `${r.ratio} 대조: ${r.pass ? 'PASS' : 'FAIL'}`;
      } else {
        log.textContent = '검사용 이미지를 불러오는 중…';
        if (!(await api.loadImageFromUrl(GRID_URL))) throw new Error('검사용 이미지를 불러오지 못했습니다');
        const summary = [];
        for (const ratio of api.ratios) {
          log.textContent = `${ratio} 검사 중…`;
          api.setRatio(ratio);
          api.applyText(PRESETS[ratio]);
          summary.push(await runOne(''));
        }
        if (IS_LOCAL && saveBox.checked) {
          await save('evidence/card2/ratio-check.json', new Blob([JSON.stringify({ checkedAt: new Date().toISOString(), userAgent: navigator.userAgent, results: summary }, null, 2)], { type: 'application/json' }));
        }
        const passed = summary.filter((r) => r.pass).length;
        log.textContent = `세 비율 검사 완료: ${passed}/3 PASS${IS_LOCAL && saveBox.checked ? ' · evidence/card2에 저장함' : ''}`;
      }
    } catch (err) {
      log.textContent = `검사 실패: ${err.message}`;
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  });
}
