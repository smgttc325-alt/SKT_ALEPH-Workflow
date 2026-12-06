// 화면 연결: 컨트롤 → state → 다음 프레임에 renderScene().
// 화면에만 있고 state에는 없는 편집 값을 만들지 않는다.
// 다운로드 파일은 미리보기 캔버스를 다시 그린 뒤 그 캔버스를 그대로 PNG로 만든다 (T03-C11~C13).

import { createDefaultState, OUTPUT_SIZES, RATIOS, LIMITS, TEXT_COLORS, clamp } from './state.js';
import { renderScene } from './render.js';
import { readImageFile, formatBytes, formatName } from './loader.js';
import { ensureFonts } from './fonts.js';

const state = createDefaultState();
const $ = (id) => document.getElementById(id);

const el = {
  fileInput: $('file-input'),
  pickImage: $('pick-image'),
  clearImage: $('clear-image'),
  imageInfo: $('image-info'),
  bgColor: $('bg-color'),
  ratioInfo: $('ratio-info'),
  stage: $('stage'),
  preview: $('preview'),
  status: $('status'),
  download: $('download'),
  textContent: $('text-content'),
  posX: $('pos-x'),
  posXNum: $('pos-x-num'),
  posY: $('pos-y'),
  posYNum: $('pos-y-num'),
  size: $('text-size'),
  sizeNum: $('text-size-num'),
  color: $('text-color'),
  swatches: $('color-swatches'),
  shadow: $('text-shadow'),
};

const ctx = el.preview.getContext('2d');

// ---------- 그리기 ----------

function sizePreviewCanvas() {
  const { width, height } = OUTPUT_SIZES[state.ratio];
  if (el.preview.width !== width) el.preview.width = width;
  if (el.preview.height !== height) el.preview.height = height;
}

function renderNow() {
  renderQueued = false;
  sizePreviewCanvas();
  renderScene(ctx, state, el.preview.width, el.preview.height);
}

let renderQueued = false;
function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    if (renderQueued) renderNow();
  });
}

// 글꼴이 준비된 상태로 미리보기를 다시 그리고, 바로 그 캔버스를 파일로 만든다.
// 미리보기 캔버스의 내부 크기가 곧 출력 크기이므로 미리보기와 파일이 같은 픽셀이 된다.
async function exportPng() {
  const fontsOk = await ensureFonts();
  renderNow();
  const blob = await new Promise((resolve) => el.preview.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('toBlob failed');
  return { blob, width: el.preview.width, height: el.preview.height, fontsOk };
}

// ---------- 비율 ----------

function updateRatioControls() {
  const { width, height } = OUTPUT_SIZES[state.ratio];
  el.ratioInfo.textContent = `출력 ${width}×${height}px`;
  const radio = document.querySelector(`input[name="ratio"][value="${state.ratio}"]`);
  if (radio) radio.checked = true;
}

function setRatio(ratio) {
  if (!OUTPUT_SIZES[ratio]) return false;
  state.ratio = ratio;
  updateRatioControls();
  requestRender();
  return true;
}

for (const radio of document.querySelectorAll('input[name="ratio"]')) {
  radio.addEventListener('change', () => {
    if (!setRatio(radio.value)) return;
    const { width, height } = OUTPUT_SIZES[state.ratio];
    setStatus(`비율을 ${state.ratio}(${width}×${height}px)로 바꿨습니다. 문구 위치는 화면 비율 기준(%)이라 그대로 따라갑니다.`, 'info');
  });
}

// ---------- 상태 메시지 ----------

function setStatus(message, kind = 'info') {
  el.status.textContent = message;
  el.status.dataset.kind = kind;
}

// ---------- 이미지 ----------

function renderImageInfo() {
  const img = state.image;
  if (!img) {
    el.imageInfo.innerHTML = '<p class="muted">이미지 없음 · 배경색만 사용 중</p>';
    el.clearImage.disabled = true;
    return;
  }
  el.imageInfo.replaceChildren();
  const rows = [
    ['파일', img.name],
    ['형식', formatName(img.format)],
    ['크기', `${img.width}×${img.height}px`],
    ['용량', formatBytes(img.bytes)],
  ];
  const dl = document.createElement('dl');
  for (const [k, v] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.append(dt, dd);
  }
  el.imageInfo.append(dl);
  el.clearImage.disabled = false;
}

let loadSeq = 0;
async function loadImageFile(file) {
  const seq = ++loadSeq;
  const name = file?.name ?? '';
  setStatus(`불러오는 중 · ${name}`, 'busy');

  const result = await readImageFile(file);

  // 더 나중에 고른 파일이 있으면 이 결과는 버린다.
  if (seq !== loadSeq) {
    if (result.ok) result.image.bitmap.close?.();
    return false;
  }

  if (!result.ok) {
    setStatus(`불러오지 못했습니다 · ${name} — ${result.reason} 지금까지의 작업은 그대로 유지됩니다.`, 'error');
    return false;
  }

  const previous = state.image;
  state.image = result.image;
  previous?.bitmap.close?.();
  renderImageInfo();
  requestRender();
  const { format, width, height } = result.image;
  setStatus(`${formatName(format)} 이미지를 불러왔습니다 · ${name} (${width}×${height})`, 'ok');
  return true;
}

el.pickImage.addEventListener('click', () => el.fileInput.click());

el.fileInput.addEventListener('change', () => {
  const file = el.fileInput.files[0];
  el.fileInput.value = ''; // 같은 파일을 다시 골라도 change가 일어나게 한다.
  if (file) loadImageFile(file);
});

el.clearImage.addEventListener('click', () => {
  if (!state.image) return;
  const name = state.image.name;
  state.image.bitmap.close?.();
  state.image = null;
  renderImageInfo();
  requestRender();
  setStatus(`이미지를 뺐습니다 · ${name}. 문구와 설정은 그대로입니다.`, 'info');
});

el.bgColor.addEventListener('input', () => {
  state.background = el.bgColor.value;
  requestRender();
});

// 끌어다 놓기: 페이지 어디에 놓아도 불러오고, 브라우저가 파일을 열어 버리지 않게 막는다.
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');

window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  dragDepth += 1;
  el.stage.classList.add('drop-ready');
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) el.stage.classList.remove('drop-ready');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  el.stage.classList.remove('drop-ready');
  const files = [...(e.dataTransfer?.files ?? [])];
  if (files.length === 0) return;
  if (files.length > 1) setStatus(`파일 ${files.length}개 중 첫 번째만 불러옵니다.`, 'info');
  loadImageFile(files[0]);
});

// ---------- 문구 ----------

function round1(v) {
  return Math.round(v * 10) / 10;
}

function syncTextControls() {
  const t = state.text;
  el.textContent.value = t.content;
  el.posX.value = el.posXNum.value = t.x;
  el.posY.value = el.posYNum.value = t.y;
  el.size.value = el.sizeNum.value = t.size;
  el.color.value = t.color;
  el.shadow.checked = t.shadow;
  document.querySelector(`input[name="align"][value="${t.align}"]`).checked = true;
  document.querySelector(`input[name="weight"][value="${t.weight}"]`).checked = true;
  for (const b of el.swatches.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.color === t.color));
  }
}

el.textContent.addEventListener('input', () => {
  state.text.content = el.textContent.value;
  requestRender();
});

// 슬라이더와 숫자 칸 한 쌍. 범위를 벗어난 숫자는 반영하지 않고, 입력을 마치면 현재 값으로 되돌린다.
function bindRangePair(range, number, key, { min, max }, label, unit) {
  range.addEventListener('input', () => {
    state.text[key] = Number(range.value);
    number.value = range.value;
    requestRender();
  });
  number.addEventListener('input', () => {
    const v = number.valueAsNumber;
    if (Number.isFinite(v) && v >= min && v <= max) {
      state.text[key] = v;
      range.value = v;
      requestRender();
    }
  });
  number.addEventListener('change', () => {
    const v = number.valueAsNumber;
    if (!(Number.isFinite(v) && v >= min && v <= max)) {
      setStatus(`${label}는 ${min}~${max}${unit} 사이로 입력하세요. 이전 값(${state.text[key]}${unit})을 유지합니다.`, 'warn');
    }
    number.value = state.text[key];
  });
}

bindRangePair(el.posX, el.posXNum, 'x', LIMITS.pos, '가로 위치', '%');
bindRangePair(el.posY, el.posYNum, 'y', LIMITS.pos, '세로 위치', '%');
bindRangePair(el.size, el.sizeNum, 'size', LIMITS.size, '글자 크기', 'px');

function setTextColor(color) {
  state.text.color = color;
  syncTextControls();
  requestRender();
}

el.color.addEventListener('input', () => setTextColor(el.color.value));

for (const color of TEXT_COLORS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.dataset.color = color;
  b.style.setProperty('--swatch', color);
  b.title = color;
  b.setAttribute('aria-label', `글자색 ${color}`);
  b.addEventListener('click', () => setTextColor(color));
  el.swatches.append(b);
}

for (const radio of document.querySelectorAll('input[name="align"]')) {
  radio.addEventListener('change', () => {
    state.text.align = radio.value;
    requestRender();
  });
}
for (const radio of document.querySelectorAll('input[name="weight"]')) {
  radio.addEventListener('change', () => {
    state.text.weight = Number(radio.value);
    requestRender();
  });
}

el.shadow.addEventListener('change', () => {
  state.text.shadow = el.shadow.checked;
  requestRender();
});

// 미리보기를 끌어서 문구 위치 옮기기. 화면 크기 대비 비율로 바꾸므로 출력 크기와 무관하다.
let drag = null;
el.preview.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const r = el.preview.getBoundingClientRect();
  drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: state.text.x, y0: state.text.y, w: r.width, h: r.height };
  el.preview.classList.add('dragging');
  try {
    el.preview.setPointerCapture(e.pointerId);
  } catch {
    // 포인터 캡처를 못 해도 캔버스 위에서는 끌기가 동작한다.
  }
});
el.preview.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  state.text.x = round1(clamp(drag.x0 + ((e.clientX - drag.sx) / drag.w) * 100, LIMITS.pos.min, LIMITS.pos.max));
  state.text.y = round1(clamp(drag.y0 + ((e.clientY - drag.sy) / drag.h) * 100, LIMITS.pos.min, LIMITS.pos.max));
  el.posX.value = el.posXNum.value = state.text.x;
  el.posY.value = el.posYNum.value = state.text.y;
  requestRender();
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  drag = null;
  el.preview.classList.remove('dragging');
}
el.preview.addEventListener('pointerup', endDrag);
el.preview.addEventListener('pointercancel', endDrag);

// ---------- 다운로드 ----------

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

el.download.addEventListener('click', async () => {
  el.download.disabled = true;
  try {
    const { blob, width, height, fontsOk } = await exportPng();
    const name = `hanjang-${state.ratio.replace(':', 'x')}-${timestamp()}.png`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);

    const fontNote = fontsOk ? '' : ' — 글꼴을 불러오지 못해 기본 글꼴로 저장되었을 수 있습니다.';
    setStatus(`PNG로 저장했습니다 · ${name} (${width}×${height}, ${formatBytes(blob.size)})${fontNote}`, fontsOk ? 'ok' : 'warn');
  } catch {
    setStatus('PNG 파일을 만들지 못했습니다. 다시 시도해 주세요. 작업 내용은 그대로입니다.', 'error');
  } finally {
    el.download.disabled = false;
  }
});

// ---------- 시작 ----------

function init() {
  updateRatioControls();
  el.bgColor.value = state.background;
  syncTextControls();
  renderImageInfo();
  sizePreviewCanvas();
  requestRender();
  setStatus('이미지를 불러오거나 오른쪽에서 문구를 바꿔 보세요.', 'info');

  ensureFonts().then((ok) => {
    requestRender();
    if (!ok) setStatus('글꼴(Pretendard)을 불러오지 못해 기본 글꼴로 보입니다.', 'warn');
  });

  // 주소에 ?check를 붙이면 미리보기와 다운로드 파일 대조 검사 패널을 연다 (카드 2 증빙용).
  if (new URLSearchParams(location.search).has('check')) {
    import('./check.js').then((m) =>
      m.mountCheckPanel({
        state,
        preview: el.preview,
        ratios: RATIOS,
        renderNow,
        exportPng,
        setRatio,
        setStatus,
        applyText(partial) {
          Object.assign(state.text, partial);
          syncTextControls();
          renderNow();
        },
        async loadImageFromUrl(url) {
          const res = await fetch(url);
          const blob = await res.blob();
          const name = url.split('/').pop();
          const ok = await loadImageFile(new File([blob], name, { type: blob.type }));
          renderNow();
          return ok;
        },
      }),
    );
  }
}

init();
