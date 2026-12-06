// 카드 3 극단 입력 12건 검사기 (?check 패널의 "극단 입력 12건" 버튼).
// 판정 기준은 evidence/edge-cases.md ①에 검사 전에 적어 둔 예상 결과다.
// 앱이 띄우는 경고와 따로, 검사기가 스스로 잰다:
//  - 카드 밖으로 나감: 줄마다 measureText의 실제 잉크 경계를 정렬·위치로 계산
//  - 이모지 쪼개짐: Intl.Segmenter로 나눈 글자(그래핌)가 원래 문구에 있던 글자인지
//  - 미리보기 = 파일: 카드 2와 같은 compareCurrent (크기, 픽셀 차이, 문구 영역, 글자 줄)
// 로컬 서버에서는 건마다 비교 이미지와 전체 결과 JSON을 evidence/card3/<before|after>/에 저장한다.

import { renderScene, layoutText, fontString } from './render.js';
import { createDefaultState } from './state.js';
import { compareCurrent, compositeImage, save, makeCanvas, pixelsOf, sameBox, sameLines, cropOf } from './check.js';

const IMAGES = {
  landscape: { url: 'samples/landscape-sunset.jpg', label: '가로형 사진(1600×1000 JPEG)' },
  portrait: { url: 'samples/portrait-night.png', label: '세로형 사진(1000×1600 PNG)' },
  transparent: { url: 'samples/transparent-circles.png', label: '투명 PNG(1200×1200)' },
};
const TRUNCATED_URL = 'samples/reject/truncated.png';

const LONG_KO =
  '한 장 공방은 사진 한 장과 문장 하나로 마음을 전하는 카드를 만드는 도구입니다. 오늘 있었던 작은 일, 오래 기억하고 싶은 말, 친구에게 건네고 싶은 응원을 적어 보세요. 글자가 많아지면 줄이 늘어나고 카드 밖으로 넘칠 수 있으니 미리보기를 보면서 크기와 위치를 고르면 됩니다.';
const MIXED = 'Hanjang Gongbang 2026: 사진 1장 + Text 1줄 = Card!';
const NEWLINES = '첫째 줄\n\n셋째 줄 (위는 빈 줄)\n넷째 줄';
const EMOJI = '오늘도 해냈다 \u{1F389} 내일도 화이팅 \u{1F4AA}✨';
const URL_TEXT = 'https://example.com/hanjang-gongbang/cards/2026/12/very-long-path-without-spaces';
// 가족(ZWJ 4명) · 한국 국기(지역 표시 문자 2개) · 피부색 엄지 · 피부색 개발자(ZWJ) · 무지개 깃발(변형 선택자+ZWJ)
const ZWJ_SET =
  '\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}' +
  '\u{1F1F0}\u{1F1F7}' +
  '\u{1F44D}\u{1F3FD}' +
  '\u{1F469}\u{1F3FB}‍\u{1F4BB}' +
  '\u{1F3F3}️‍\u{1F308}';
const E11_TEXT = '범위 밖 숫자를 넣어도\n이 카드는 그대로입니다';

// checks: 이 건에서 따로 재는 항목. 모든 건에 공통으로 "미리보기 = 파일"과 "오류 없음"을 잰다.
const CASES = [
  { id: 'E01', kind: '긴 한글 문구', image: 'landscape', ratio: '1:1', text: { content: LONG_KO }, checks: ['spaceWrap', 'warning'] },
  { id: 'E02', kind: '한글·영문 혼합', image: null, ratio: '1:1', text: { content: MIXED }, checks: ['contentKept', 'fitsWidth', 'inBounds'] },
  { id: 'E03', kind: '줄바꿈', image: 'portrait', ratio: '1:1', text: { content: NEWLINES }, checks: ['blankLine'] },
  { id: 'E04', kind: '이모지', image: 'portrait', ratio: '1:1', text: { content: EMOJI }, checks: ['emojiColor', 'inBounds'] },
  { id: 'E05', kind: '빈 문구', image: 'landscape', ratio: '1:1', text: { content: '' }, checks: ['noText'] },
  { id: 'E06', kind: '세로형 이미지', image: 'portrait', ratio: '1:1', text: {}, crop: { x0: 0, x1: 1000, y0: 300, y1: 1300 }, checks: ['crop'] },
  { id: 'E07', kind: '가로형 이미지', image: 'landscape', ratio: '9:16', text: {}, crop: { x0: 519, x1: 1081, y0: 0, y1: 1000 }, checks: ['crop'] },
  { id: 'E08', kind: '투명 이미지', image: 'transparent', ratio: '4:5', text: {}, checks: ['opaque'] },
  { id: 'E09', kind: '띄어쓰기 없는 긴 URL', image: null, ratio: '1:1', text: { content: URL_TEXT }, checks: ['contentKept', 'fitsWidth', 'inBounds'] },
  { id: 'E10', kind: '조합 이모지 연속', image: null, ratio: '1:1', text: { content: ZWJ_SET.repeat(3), size: 96 }, checks: ['fitsWidth', 'noSplit', 'inBounds'] },
  { id: 'E11', kind: '범위 밖 숫자 입력', image: 'landscape', ratio: '1:1', text: { content: E11_TEXT, size: 80, x: 40, y: 60, color: '#ffd166' }, special: 'numbers' },
  { id: 'E12', kind: '끝이 잘린 PNG', keepState: true, special: 'truncated' },
];

const SEG = new Intl.Segmenter('ko', { granularity: 'grapheme' });
const graphemes = (s) => Array.from(SEG.segment(s), (x) => x.segment);
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const short = (s, n = 48) => {
  const one = s.replace(/\n/g, '⏎');
  const g = graphemes(one);
  return g.length > n ? `${g.slice(0, n).join('')}…(${graphemes(s).length}자)` : one;
};

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

// ---------- 측정 ----------

// 줄마다 글자 잉크 범위. drawText와 같은 정렬·기준선으로 measureText의 실제 경계를 쓴다.
function measureInk(state, W, H) {
  const ctx = makeCanvas(W, H).getContext('2d');
  const layout = layoutText(ctx, state.text, W, H);
  ctx.textAlign = state.text.align;
  ctx.textBaseline = 'middle';
  const lines = layout.lines.map((line, i) => {
    const m = ctx.measureText(line);
    const y = layout.top + layout.lineHeight * (i + 0.5);
    const entry = { i, line, width: m.width };
    if (line.trim()) {
      entry.left = layout.anchorX - m.actualBoundingBoxLeft;
      entry.right = layout.anchorX + m.actualBoundingBoxRight;
      entry.top = y - m.actualBoundingBoxAscent;
      entry.bottom = y + m.actualBoundingBoxDescent;
    }
    return entry;
  });
  const inked = lines.filter((l) => 'left' in l);
  const outside = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const b of inked) {
    outside.left = Math.max(outside.left, -b.left);
    outside.right = Math.max(outside.right, b.right - W);
    outside.top = Math.max(outside.top, -b.top);
    outside.bottom = Math.max(outside.bottom, b.bottom - H);
  }
  for (const k of Object.keys(outside)) outside[k] = Math.max(0, Math.round(outside[k]));
  return {
    lines,
    inked,
    outside,
    isOut: Object.values(outside).some((v) => v >= 1),
    maxWidth: (W * state.text.boxWidth) / 100,
    lineHeight: layout.lineHeight,
  };
}

function sidesText(o) {
  const names = { left: '왼쪽', right: '오른쪽', top: '위', bottom: '아래' };
  return Object.entries(o)
    .filter(([, v]) => v >= 1)
    .map(([k, v]) => `${names[k]} ${v}px`)
    .join(', ');
}

function overflowWarningShown() {
  const w = document.getElementById('overflow-warning');
  return !!w && !w.hidden && w.getClientRects().length > 0 && w.textContent.trim() !== '';
}

function countDiff(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

function snapshot(api) {
  const { state, preview } = api;
  return {
    json: JSON.stringify({ ratio: state.ratio, background: state.background, image: state.image ? state.image.name : null, text: state.text }),
    text: { ...state.text },
    image: state.image,
    pixels: preview.getContext('2d').getImageData(0, 0, preview.width, preview.height).data,
  };
}

// ---------- 건마다 재는 항목 ----------

const CHECKS = {
  spaceWrap({ c, ink }) {
    const joined = ink.lines.map((l) => l.line).join(' ');
    const widest = Math.max(...ink.lines.map((l) => l.width));
    const ok = joined === c.text.content && widest <= ink.maxWidth + 0.5;
    return { label: '띄어쓰기 단위 줄바꿈', ok, detail: `${ink.lines.length}줄, ${joined === c.text.content ? '모두 띄어쓰기 자리에서 나뉨' : '띄어쓰기가 아닌 곳에서 나뉨'}, 가장 긴 줄 ${Math.round(widest)}px / 기준 폭 ${Math.round(ink.maxWidth)}px` };
  },
  warning({ ink }) {
    const shown = overflowWarningShown();
    return { label: '넘침 경고', ok: shown === ink.isOut, detail: `카드 밖 ${ink.isOut ? `있음(${sidesText(ink.outside)})` : '없음'} / 넘침 경고 ${shown ? '보임' : '없음'}` };
  },
  contentKept({ c, ink }) {
    const strip = (s) => s.replace(/\s/g, '');
    const ok = strip(ink.lines.map((l) => l.line).join('')) === strip(c.text.content);
    return { label: '글자 보존', ok, detail: ok ? `${graphemes(strip(c.text.content)).length}자 모두 배치됨` : '배치에서 빠지거나 바뀐 글자가 있음' };
  },
  fitsWidth({ ink }) {
    const widest = Math.max(...ink.lines.map((l) => l.width));
    return { label: '기준 폭 안 줄바꿈', ok: widest <= ink.maxWidth + 0.5, detail: `${ink.lines.length}줄, 가장 긴 줄 ${Math.round(widest)}px / 기준 폭 ${Math.round(ink.maxWidth)}px` };
  },
  inBounds({ ink }) {
    return { label: '카드 안', ok: !ink.isOut, detail: ink.isOut ? `카드 밖으로 나감: ${sidesText(ink.outside)}` : '모든 줄이 카드 안' };
  },
  blankLine({ ink, result }) {
    const layoutLines = ink.lines.length;
    const blanks = ink.lines.filter((l) => l.line === '').length;
    const bands = result.linesPreview;
    let gaps = [];
    if (bands.length >= 3) gaps = [bands[1].top - bands[0].bottom, bands[2].top - bands[1].bottom];
    const ok = layoutLines === 4 && ink.lines[1].line === '' && bands.length === 3 && gaps[0] > gaps[1] + ink.lineHeight * 0.5;
    return { label: '빈 줄 유지', ok, detail: `배치 ${layoutLines}줄(빈 줄 ${blanks}개), 글자 줄 ${bands.length}개, 줄 사이 간격 ${gaps.join('px / ')}px` };
  },
  emojiColor({ c, api }) {
    const list = [...new Set(graphemes(c.text.content).filter((g) => EMOJI_RE.test(g)))];
    const size = api.state.text.size;
    const cv = makeCanvas(size * 3, size * 2);
    const x = cv.getContext('2d', { willReadFrequently: true });
    const rows = list.map((g) => {
      x.clearRect(0, 0, cv.width, cv.height);
      x.font = fontString(api.state.text);
      x.fillStyle = api.state.text.color;
      x.textAlign = 'left';
      x.textBaseline = 'middle';
      x.fillText(g, size * 0.5, size);
      const d = x.getImageData(0, 0, cv.width, cv.height).data;
      let colored = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) colored++;
      }
      return { g, colored, ok: colored >= 20 };
    });
    return { label: '이모지 컬러 표시', ok: rows.length > 0 && rows.every((r) => r.ok), detail: rows.map((r) => `${r.g} 색 픽셀 ${r.colored}`).join(', ') };
  },
  noSplit({ c, ink }) {
    const set = new Set(graphemes(c.text.content));
    const broken = [];
    ink.lines.forEach(({ line }, i) => {
      for (const g of graphemes(line)) if (!set.has(g)) broken.push(`${i + 1}줄에 쪼개진 글자 ${[...g].map((ch) => ch.codePointAt(0).toString(16).toUpperCase()).join('+')}`);
      if (/^[‍️\u{1F3FB}-\u{1F3FF}]/u.test(line)) broken.push(`${i + 1}줄이 이어 붙이는 문자로 시작`);
      if (/‍$/.test(line)) broken.push(`${i + 1}줄이 ZWJ로 끝남`);
      const ri = (line.match(/\p{Regional_Indicator}/gu) || []).length;
      if (ri % 2) broken.push(`${i + 1}줄 국기 문자 ${ri}개(홀수)`);
    });
    return { label: '이모지 안 쪼개짐', ok: broken.length === 0, detail: broken.length ? broken.slice(0, 4).join('; ') : `${ink.lines.length}줄, 모든 이모지가 한 줄 안에 온전함` };
  },
  // 문구 픽셀: 카드 2와 같은 문구 색 마스크로 0개인지 본다.
  // 다른 캔버스에 그린 "문구 없는 그림"과는 이미지 축소 차이(카드 2에서 확인한 최대 4/255)만 있어야 한다.
  // 글자가 하나라도 그려졌다면 그 자리 차이는 수십~수백이 된다.
  noText({ api, result }) {
    const { state, preview } = api;
    const W = preview.width;
    const H = preview.height;
    const base = makeCanvas(W, H);
    renderScene(base.getContext('2d'), { ...state, text: { ...state.text, content: '' } }, W, H);
    const a = preview.getContext('2d').getImageData(0, 0, W, H).data;
    const b = base.getContext('2d').getImageData(0, 0, W, H).data;
    let maxDiff = 0;
    for (let i = 0; i < a.length; i++) maxDiff = Math.max(maxDiff, Math.abs(a[i] - b[i]));
    const ok = !result.textPreview && !result.textFile && maxDiff <= 4 && result.fileBytes > 0;
    return { label: '사진만 그려짐', ok, detail: `문구 색 픽셀 ${result.textPreview ? '있음' : '0개'}, 문구 없이 따로 그린 그림과 최대 차이 ${maxDiff}/255, 파일 ${Math.round(result.fileBytes / 1024)}KB` };
  },
  crop({ c, api, result }) {
    const { state, preview } = api;
    const W = preview.width;
    const H = preview.height;
    const cr = cropOf(state, W, H);
    const e = c.crop;
    const cropOk = !!cr && cr.x0 === e.x0 && cr.x1 === e.x1 && cr.y0 === e.y0 && cr.y1 === e.y1;
    // 배경을 자홍색으로 바꿔 같은 renderScene으로 그렸을 때 자홍색이 한 픽셀도 없으면 빈틈이 없다.
    const probe = makeCanvas(W, H);
    renderScene(probe.getContext('2d'), { ...state, background: '#ff00ff', text: { ...state.text, content: '' } }, W, H);
    const d = probe.getContext('2d').getImageData(0, 0, W, H).data;
    let gap = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] < 5 && d[i + 2] > 250) gap++;
    const got = cr ? `x ${cr.x0}~${cr.x1}, y ${cr.y0}~${cr.y1}` : '이미지 없음';
    return { label: '잘림 구간·빈틈', ok: cropOk && gap === 0 && result.checks.size, detail: `원본 ${got} 표시 (예상 x ${e.x0}~${e.x1}, y ${e.y0}~${e.y1}), 빈틈 픽셀 ${gap}` };
  },
  async opaque({ api, blob }) {
    const file = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const d = pixelsOf(file, file.width, file.height);
    file.close?.();
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) clear++;
    const bg = hexToRgb(api.state.background);
    const corner = [d[0], d[1], d[2]];
    const cornerOk = corner.every((v, i) => v === bg[i]);
    return { label: '투명 부분에 배경색', ok: clear === 0 && cornerOk, detail: `불투명하지 않은 픽셀 ${clear}, 왼쪽 위 모서리 rgb(${corner.join(',')}) / 배경색 rgb(${bg.join(',')})` };
  },
};

function checkMatch(result) {
  const boxEq = (a, b) => (!a && !b) || sameBox(a, b);
  const ok = result.checks.size && result.diffChannels === 0 && boxEq(result.textPreview, result.textFile) && sameLines(result.linesPreview, result.linesFile);
  return { label: '미리보기 = 파일', ok, detail: `${result.file.join('×')}, 다른 채널 ${result.diffChannels}개, 글자 줄 ${result.linesPreview.length}/${result.linesFile.length}` };
}

// ---------- 특수 절차: E11 숫자 칸, E12 잘린 PNG ----------

// 사람이 칸을 고르고(전체 선택) 한 글자씩 치는 것과 같게: 글자마다 input 이벤트, 끝에 change.
async function typeInto(field, value, read) {
  field.focus();
  const seen = [];
  const steps = value === '' ? [''] : [...value].map((_, i) => value.slice(0, i + 1));
  for (const v of steps) {
    field.value = v;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    seen.push(read());
    await nextFrame();
  }
  field.dispatchEvent(new Event('change', { bubbles: true }));
  field.blur();
  await nextFrame();
  return seen;
}

async function runNumbers(api) {
  const entries = [
    ['text-size-num', 'size', '글자 크기', 'px', '0'],
    ['text-size-num', 'size', '글자 크기', 'px', '999'],
    ['text-size-num', 'size', '글자 크기', 'px', ''],
    ['pos-x-num', 'x', '가로 위치', '%', '-20'],
    ['pos-x-num', 'x', '가로 위치', '%', '150'],
  ];
  const first = snapshot(api);
  const statusEl = document.getElementById('status');
  const checks = [];
  for (const [id, key, label, unit, value] of entries) {
    const before = snapshot(api);
    api.setStatus('검사: 숫자 칸에 입력하기 전', 'info');
    const field = document.getElementById(id);
    const seen = await typeInto(field, value, () => api.state.text[key]);
    api.renderNow();
    const now = snapshot(api);
    const kept = now.json === before.json;
    const px = countDiff(now.pixels, before.pixels);
    const warned = statusEl.dataset.kind === 'warn';
    const shows = field.value === String(api.state.text[key]);
    checks.push({
      label: `${label} "${value === '' ? '빈칸' : value}"`,
      ok: kept && px === 0 && warned && shows,
      detail: `입력 중 값 ${seen.join(' → ')}${unit}, 끝 값 ${api.state.text[key]}${unit} (입력 전 ${before.text[key]}${unit}), 미리보기 다른 채널 ${px}개, 경고 ${warned ? `보임: "${statusEl.textContent}"` : '없음'}`,
    });
  }
  const last = snapshot(api);
  const changed = Object.keys(first.text).filter((k) => JSON.stringify(first.text[k]) !== JSON.stringify(last.text[k]));
  checks.push({
    label: '처음 편집 내용 그대로',
    ok: last.json === first.json && countDiff(last.pixels, first.pixels) === 0,
    detail: changed.length ? `바뀐 값: ${changed.map((k) => `${k} ${first.text[k]} → ${last.text[k]}`).join(', ')}` : '문구·크기·위치·색·이미지와 미리보기 픽셀이 처음과 같음',
  });
  return checks;
}

async function runTruncated(api) {
  const before = snapshot(api);
  const statusEl = document.getElementById('status');
  const loaded = await api.loadImageFromUrl(TRUNCATED_URL);
  api.renderNow();
  const now = snapshot(api);
  const img = api.state.image;
  const px = countDiff(now.pixels, before.pixels);
  return [
    {
      label: '잘린 PNG 거부',
      ok: !loaded && img === before.image,
      detail: loaded ? `받아들임: 이미지가 ${img.name}(${img.width}×${img.height})로 바뀜` : `거부함, 기존 이미지 ${img ? img.name : '없음'} 유지`,
    },
    { label: '거부 이유 표시', ok: !loaded && statusEl.dataset.kind === 'error', detail: `상태(${statusEl.dataset.kind}): "${statusEl.textContent}"` },
    { label: '기존 편집 내용 그대로', ok: now.json === before.json && px === 0, detail: `상태 ${now.json === before.json ? '같음' : '바뀜'}, 미리보기 다른 채널 ${px}개` },
  ];
}

// ---------- 실행 ----------

async function setup(api, c) {
  const defaults = createDefaultState();
  api.applyBackground(defaults.background);
  api.setRatio(c.ratio);
  api.applyText({ ...defaults.text, ...c.text });
  if (c.image) {
    if (!(await api.loadImageFromUrl(IMAGES[c.image].url))) throw new Error(`${IMAGES[c.image].url}를 불러오지 못했습니다`);
  } else {
    api.clearImage();
  }
  api.renderNow();
}

function describeInput(api, c) {
  const t = api.state.text;
  const img = c.keepState ? 'E11 상태에서 truncated.png 불러오기' : c.image ? IMAGES[c.image].label : '이미지 없음(배경색)';
  return `"${short(t.content)}" · ${img} · ${api.state.ratio} · ${t.size}px · ${{ left: '왼쪽', center: '가운데', right: '오른쪽' }[t.align]} 정렬 · 위치 (${t.x}%, ${t.y}%)`;
}

async function runCase(api, c, errors) {
  if (!c.keepState) await setup(api, c);
  const input = describeInput(api, c);
  const special = c.special === 'numbers' ? await runNumbers(api) : c.special === 'truncated' ? await runTruncated(api) : [];
  const { result, blob } = await compareCurrent(api);
  const [W, H] = result.preview;
  const ink = measureInk(api.state, W, H);
  const checks = [checkMatch(result), ...special];
  for (const name of c.checks ?? []) checks.push(await CHECKS[name]({ api, c, result, blob, ink, W, H }));
  await nextFrame();
  checks.push({ label: '오류 없음', ok: errors.length === 0, detail: errors.length ? errors.join(' / ') : '예외·오류 0건' });
  return {
    id: c.id,
    kind: c.kind,
    input,
    ratio: api.state.ratio,
    output: [W, H],
    lines: ink.lines.map((l) => l.line),
    outside: ink.outside,
    warningShown: overflowWarningShown(),
    checks,
    pass: checks.every((k) => k.ok),
    compare: result,
    blob,
    ink,
  };
}

function ensureList(host) {
  let list = host.querySelector('.edge-list');
  if (!list) {
    list = document.createElement('ol');
    list.className = 'edge-list';
    host.append(list);
  }
  list.replaceChildren();
  return list;
}

function addItem(list, rec) {
  const li = document.createElement('li');
  li.className = rec.pass ? 'pass' : 'fail';
  const b = document.createElement('b');
  b.textContent = `${rec.id} ${rec.pass ? 'PASS' : 'FAIL'}`;
  const fails = rec.checks.filter((k) => !k.ok).map((k) => `${k.label}: ${k.detail}`);
  li.append(b, ` ${rec.kind}${fails.length ? ` — ${fails.join(' | ')}` : ''}`);
  list.append(li);
}

export async function runEdgeCases(api, { saveDir = null, onProgress, host }) {
  const list = ensureList(host);
  const records = [];
  const errors = [];
  const onErr = (e) => errors.push(String(e?.message || e?.reason?.message || e?.reason || e));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onErr);
  try {
    for (const c of CASES) {
      onProgress?.(`${c.id} ${c.kind} 검사 중…`);
      errors.length = 0;
      let rec;
      try {
        rec = await runCase(api, c, errors);
      } catch (err) {
        rec = { id: c.id, kind: c.kind, input: '', checks: [{ label: '검사 실행', ok: false, detail: `검사 중 오류: ${err.message}` }], pass: false };
      }
      records.push(rec);
      addItem(list, rec);
      if (saveDir && rec.blob) {
        const notes = [
          `입력: ${rec.input}`,
          ...rec.checks.map((k) => `[${k.ok ? 'PASS' : 'FAIL'}] ${k.label}: ${k.detail}`),
          '노란 점선 = 줄마다 글자 잉크 범위(measureText), 빨간 띠 = 카드 밖으로 나간 쪽, 하늘색 = 문구 색 픽셀 경계',
        ];
        const png = await compositeImage(api, rec.compare, rec.blob, {
          title: `${rec.id} ${rec.kind} · ${rec.ratio} ${rec.output.join('×')} · ${rec.pass ? 'PASS' : 'FAIL'}`,
          notes,
          panelHeight: 480,
          minWidth: 1500,
          inkBoxes: rec.ink.inked,
          outside: rec.ink.isOut ? Object.fromEntries(Object.entries(rec.ink.outside).map(([k, v]) => [k, v >= 1])) : null,
        });
        await save(`${saveDir}/${rec.id}.png`, png);
      }
    }
  } finally {
    window.removeEventListener('error', onErr);
    window.removeEventListener('unhandledrejection', onErr);
  }

  const plain = records.map(({ blob, compare, ink, ...r }) => ({
    ...r,
    diffChannels: compare?.diffChannels,
    textBoxPreview: compare?.textPreview,
    textBoxFile: compare?.textFile,
    textBandsPreview: compare?.linesPreview?.length,
    textBandsFile: compare?.linesFile?.length,
    inkBoxes: ink?.inked.map((b) => ({ line: b.i + 1, left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom), width: Math.round(b.width) })),
  }));
  window.__edgeResults = plain;
  if (saveDir) {
    const body = JSON.stringify({ checkedAt: new Date().toISOString(), userAgent: navigator.userAgent, results: plain }, null, 2);
    await save(`${saveDir}/results.json`, new Blob([body], { type: 'application/json' }));
  }
  return { passed: records.filter((r) => r.pass).length, saved: saveDir, results: plain };
}
