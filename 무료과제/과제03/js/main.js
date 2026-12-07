// 화면 연결: 컨트롤 → state → 다음 프레임에 renderScene().
// 화면에만 있고 state에는 없는 편집 값을 만들지 않는다.
// 다운로드 파일은 미리보기 캔버스를 다시 그린 뒤 그 캔버스를 그대로 PNG로 만든다 (T03-C11~C13).

import { createDefaultState, OUTPUT_SIZES, RATIOS, LIMITS, TEXT_COLORS, clamp } from './state.js';
import { renderScene, measureOverflow } from './render.js';
import { readImageFile, formatBytes, formatName } from './loader.js';
import { ensureFonts } from './fonts.js';
import * as Templates from './templates.js';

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
  overflow: $('overflow-warning'),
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
  tplForm: $('tpl-form'),
  tplName: $('tpl-name'),
  tplList: $('tpl-list'),
  tplExport: $('tpl-export'),
  tplImport: $('tpl-import'),
  tplFile: $('tpl-file'),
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
  updateOverflowWarning();
  updateTemplateDirty();
}

// 문구가 카드 밖으로 나가면 경고만 한다 (학생 결정). 글자 크기·위치는 바꾸지 않는다.
// 읽어 주는 내용이 글자를 칠 때마다 바뀌지 않도록, 나간 방향이 달라질 때만 문장을 바꾼다.
const SIDE_NAMES = { top: '위', bottom: '아래', left: '왼쪽', right: '오른쪽' };
let overflowKey = '';
function updateOverflowWarning() {
  const out = measureOverflow(ctx, state.text, el.preview.width, el.preview.height);
  const sides = Object.keys(SIDE_NAMES).filter((k) => out[k] >= 1);
  el.overflow.title = sides.map((k) => `${SIDE_NAMES[k]} ${out[k]}px`).join(', ');
  const key = sides.join(',');
  if (key === overflowKey) return;
  overflowKey = key;
  el.overflow.hidden = sides.length === 0;
  el.overflow.textContent = sides.length
    ? `문구가 카드 밖으로 나갔습니다(${sides.map((k) => SIDE_NAMES[k]).join('·')}). 저장 파일에서도 잘리니 글자 크기나 위치를 조정하세요.`
    : '';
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

// 슬라이더와 숫자 칸 한 쌍. 숫자는 치는 동안 범위 안이면 바로 반영한다 (C06~C08).
// 입력을 마쳤을 때(change) 최종 값이 범위 밖이면, 치는 도중 반영된 값(예: "999"를 치다 생긴 "99")이 아니라
// 고치기 시작하기 전 값으로 되돌리고 경고한다 (카드 3 E11, C16).
function bindRangePair(range, number, key, { min, max }, label, unit) {
  const valid = (v) => Number.isFinite(v) && v >= min && v <= max;
  let editStart = null; // 숫자 칸을 고치기 시작할 때의 값
  range.addEventListener('input', () => {
    state.text[key] = Number(range.value);
    number.value = range.value;
    editStart = null;
    requestRender();
  });
  number.addEventListener('input', () => {
    if (editStart === null) editStart = state.text[key];
    const v = number.valueAsNumber;
    if (valid(v)) {
      state.text[key] = v;
      range.value = v;
      requestRender();
    }
  });
  number.addEventListener('change', () => {
    if (!valid(number.valueAsNumber)) {
      const restore = editStart ?? state.text[key];
      if (state.text[key] !== restore) {
        state.text[key] = restore;
        range.value = restore;
        requestRender();
      }
      setStatus(`${label}는 ${min}~${max}${unit} 사이로 입력하세요. 입력 전 값(${restore}${unit})을 유지합니다.`, 'warn');
    }
    number.value = state.text[key];
    editStart = null;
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

// ---------- 템플릿 (카드 4: T03-C17~C21) ----------
// 목록은 언제나 templates.js가 저장소와 맞춰 둔 목록으로 다시 그린다.
// activeTemplateId는 "지금 편집이 어느 템플릿에서 왔는지" 보여 주는 화면 표시용이다. 편집 값이 아니다.

let activeTemplateId = null;
let armedDeleteId = null;
let armedTimer = 0;
let renamingId = null;

function shortTime(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function button(label, act, extra = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn small ${extra}`.trim();
  b.dataset.act = act;
  b.textContent = label;
  return b;
}

function dirtyText(t) {
  return Templates.sameAsState(t, state) ? '편집 중 · 저장된 내용과 같음' : '편집 중 · 저장 안 한 변경 있음';
}

function renderTemplateList() {
  const items = Templates.list();
  if (activeTemplateId && !items.some((t) => t.id === activeTemplateId)) activeTemplateId = null;
  el.tplList.replaceChildren();
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = '저장된 템플릿이 없습니다. 이름을 적고 "새로 저장"을 누르면 지금 편집이 템플릿이 됩니다.';
    el.tplList.append(li);
    return;
  }
  for (const t of items) {
    const li = document.createElement('li');
    li.className = 'tpl-item';
    li.dataset.id = t.id;
    const active = t.id === activeTemplateId;
    if (active) {
      li.classList.add('active');
      li.setAttribute('aria-current', 'true');
    }

    if (renamingId === t.id) {
      const form = document.createElement('form');
      form.className = 'tpl-rename';
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = Templates.NAME_MAX;
      input.value = t.name;
      input.setAttribute('aria-label', '템플릿 새 이름');
      const ok = document.createElement('button');
      ok.type = 'submit';
      ok.className = 'btn small';
      ok.textContent = '확인';
      form.append(input, ok, button('취소', 'rename-cancel', 'ghost'));
      li.append(form);
    } else {
      const head = document.createElement('div');
      head.className = 'tpl-head';
      const name = document.createElement('span');
      name.className = 'tpl-name';
      name.textContent = t.name;
      name.title = t.name;
      const meta = document.createElement('span');
      meta.className = 'tpl-meta';
      meta.textContent = `${t.ratio} · ${shortTime(t.updatedAt)}`;
      meta.title = `만든 때 ${new Date(t.createdAt).toLocaleString()} / 고친 때 ${new Date(t.updatedAt).toLocaleString()}`;
      head.append(name, meta);
      li.append(head);
    }

    if (active) {
      const st = document.createElement('p');
      st.className = 'tpl-state';
      st.textContent = dirtyText(t);
      li.append(st);
    }

    const actions = document.createElement('div');
    actions.className = 'tpl-actions';
    actions.append(button('불러오기', 'load'));
    if (active) actions.append(button('덮어쓰기', 'overwrite', 'primary'));
    actions.append(button('이름', 'rename', 'ghost'));
    const armed = armedDeleteId === t.id;
    actions.append(button(armed ? '정말 삭제' : '삭제', 'delete', `danger ${armed ? 'armed' : 'ghost'}`));
    li.append(actions);
    el.tplList.append(li);
  }
}

// 편집할 때마다 "고친 내용이 아직 저장 안 됨" 표시만 바꾼다 (목록 전체를 다시 그리지 않는다).
function updateTemplateDirty() {
  if (!activeTemplateId) return;
  const st = el.tplList.querySelector('.tpl-item.active .tpl-state');
  const t = Templates.getTemplate(activeTemplateId);
  if (st && t) st.textContent = dirtyText(t);
}

function disarmDelete() {
  clearTimeout(armedTimer);
  armedDeleteId = null;
}

// 목록을 다시 그리면 누른 버튼이 사라져 키보드 초점이 문서 처음으로 간다.
// 같은 템플릿의 같은 동작 버튼으로 초점을 돌려 놓는다 (키보드로 "삭제" → Enter로 "정말 삭제"가 되게).
function focusAction(id, act) {
  const item = [...el.tplList.querySelectorAll('.tpl-item')].find((li) => li.dataset.id === id);
  item?.querySelector(`[data-act="${act}"]`)?.focus();
}

function applyTemplate(t) {
  state.ratio = t.ratio;
  state.background = t.background;
  state.text = { ...state.text, ...t.text };
  updateRatioControls();
  el.bgColor.value = state.background;
  syncTextControls();
  requestRender();
}

function templateFailed(what, reason) {
  setStatus(`${what} 못했습니다 — ${reason} 편집 내용과 목록은 그대로입니다.`, 'error');
}

el.tplForm.addEventListener('submit', (e) => {
  e.preventDefault();
  disarmDelete();
  const res = Templates.createTemplate(el.tplName.value, state);
  if (!res.ok) return templateFailed('템플릿을 저장하지', res.reason);
  activeTemplateId = res.template.id;
  el.tplName.value = '';
  renderTemplateList();
  el.tplList.querySelector('.tpl-item.active')?.scrollIntoView({ block: 'nearest' });
  setStatus(`템플릿 "${res.template.name}" 저장 완료 (${res.template.ratio}, 전체 ${Templates.list().length}개). 사진은 담지 않았습니다.`, 'ok');
});

el.tplList.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const id = e.target.closest('.tpl-item')?.dataset.id;
  if (!act || !id) return;
  const t = Templates.getTemplate(id);
  if (!t) {
    renderTemplateList();
    return setStatus('그 템플릿을 찾을 수 없습니다. 다른 창에서 지웠을 수 있어 목록을 새로 그렸습니다.', 'warn');
  }

  if (act === 'delete') {
    if (armedDeleteId !== id) {
      disarmDelete();
      armedDeleteId = id;
      armedTimer = setTimeout(() => {
        armedDeleteId = null;
        const hadFocus = el.tplList.contains(document.activeElement);
        renderTemplateList();
        if (hadFocus) focusAction(id, 'delete');
        setStatus(`5초 안에 다시 누르지 않아 "${t.name}" 삭제를 취소했습니다. 템플릿은 그대로입니다.`, 'info');
      }, 5000);
      renderTemplateList();
      focusAction(id, 'delete');
      return setStatus(`"${t.name}" 템플릿을 지우려면 5초 안에 "정말 삭제"를 한 번 더 누르세요.`, 'warn');
    }
    disarmDelete();
    // 지운 뒤 초점을 둘 이웃 항목 (초점 위치에만 쓰고, 지울 대상은 id로 찾는다).
    const ids = Templates.list().map((x) => x.id);
    const at = ids.indexOf(id);
    const neighbor = ids[at + 1] ?? ids[at - 1];
    const res = Templates.deleteTemplate(id);
    if (!res.ok) return templateFailed('템플릿을 삭제하지', res.reason);
    if (activeTemplateId === id) activeTemplateId = null;
    renderTemplateList();
    if (neighbor) focusAction(neighbor, 'load');
    else el.tplName.focus();
    return setStatus(`템플릿 "${t.name}" 삭제 완료 (남은 템플릿 ${Templates.list().length}개). 편집 화면은 그대로입니다.`, 'ok');
  }

  disarmDelete();
  if (act === 'load') {
    renamingId = null;
    applyTemplate(t);
    activeTemplateId = id;
    renderTemplateList();
    focusAction(id, 'load');
    setStatus(`템플릿 "${t.name}" 불러오기 완료 (${t.ratio}). 사진은 템플릿에 담기지 않아 지금 사진을 그대로 씁니다.`, 'ok');
  } else if (act === 'overwrite') {
    const res = Templates.overwriteTemplate(id, state);
    if (!res.ok) return templateFailed('템플릿을 덮어쓰지', res.reason);
    renderTemplateList();
    focusAction(id, 'overwrite');
    setStatus(`템플릿 "${t.name}" 덮어쓰기 완료. 지금 편집 내용(${res.template.ratio})으로 바꿨습니다.`, 'ok');
  } else if (act === 'rename') {
    renamingId = id;
    renderTemplateList();
    const input = el.tplList.querySelector('.tpl-rename input');
    input?.focus();
    input?.select();
  } else if (act === 'rename-cancel') {
    renamingId = null;
    renderTemplateList();
    focusAction(id, 'rename');
  }
});

el.tplList.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = e.target.closest('.tpl-item')?.dataset.id;
  const input = e.target.querySelector('input');
  if (!id || !input) return;
  const before = Templates.getTemplate(id)?.name;
  const res = Templates.renameTemplate(id, input.value);
  if (!res.ok) return templateFailed('템플릿 이름을 바꾸지', res.reason);
  renamingId = null;
  renderTemplateList();
  focusAction(id, 'rename');
  setStatus(`템플릿 이름을 "${before}"에서 "${res.template.name}"(으)로 바꿨습니다.`, 'ok');
});

el.tplList.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && renamingId) {
    const id = renamingId;
    renamingId = null;
    renderTemplateList();
    focusAction(id, 'rename');
  }
});

// 다른 창(탭)에서 템플릿을 바꾸면 목록을 저장소에서 다시 읽는다.
window.addEventListener('storage', (e) => {
  if (e.key !== Templates.STORAGE_KEY) return;
  disarmDelete();
  renamingId = null;
  const { notice } = Templates.loadTemplates();
  renderTemplateList();
  setStatus(notice ?? '다른 창에서 템플릿이 바뀌어 목록을 새로 읽었습니다.', notice ? 'warn' : 'info');
});

// ---------- 템플릿 JSON 내보내기·가져오기 (카드 5: T03-C22~C24) ----------

el.tplExport.addEventListener('click', () => {
  const data = Templates.exportData();
  if (!data.templates.length) return setStatus('내보낼 템플릿이 없습니다. 먼저 "새로 저장"으로 템플릿을 만드세요.', 'warn');
  const name = `hanjang-templates-${timestamp()}.json`;
  saveBlob(new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' }), name);
  setStatus(`템플릿 ${data.templates.length}개를 JSON 파일로 내보냈습니다 · ${name}. 사진은 담기지 않습니다.`, 'ok');
});

el.tplImport.addEventListener('click', () => el.tplFile.click());

el.tplFile.addEventListener('change', async () => {
  const file = el.tplFile.files?.[0];
  el.tplFile.value = ''; // 같은 파일을 다시 고를 수 있게
  if (file) await importTemplateFile(file);
});

// 파일 읽기 → JSON 구문 → 전체 검사 → 모두 통과할 때만 한 번에 저장.
// 거부하면 저장소와 목록을 건드리지 않고, 이유와 가져오기 전후 개수를 보여 준다.
async function importTemplateFile(file) {
  disarmDelete();
  renamingId = null;
  const before = Templates.list().length;
  const reject = (why) =>
    setStatus(`JSON 가져오기 거부 · ${file.name}: ${why} 아무것도 저장하지 않았습니다 (템플릿 ${before}개 → ${before}개, 그대로).`, 'error');

  if (!/\.json$/i.test(file.name)) return reject('.json 파일만 가져올 수 있습니다.');
  if (file.size === 0) return reject('빈 파일입니다.');
  if (file.size > Templates.IMPORT_MAX_BYTES) return reject(`파일이 너무 큽니다 (${formatBytes(file.size)}, 최대 ${formatBytes(Templates.IMPORT_MAX_BYTES)}).`);

  let text;
  try {
    text = await file.text();
  } catch {
    return reject('파일을 읽지 못했습니다.');
  }

  const parsed = Templates.parseImport(text);
  if (!parsed.ok) {
    const more = parsed.errors.length > 2 ? ` 외 ${parsed.errors.length - 2}건.` : '';
    return reject(`${parsed.errors.slice(0, 2).join(' ')}${more}`);
  }
  if (!parsed.templates.length) {
    return setStatus(`${file.name}에 템플릿이 없어 바뀐 것이 없습니다 (템플릿 ${before}개 그대로).`, 'warn');
  }

  const res = Templates.importTemplates(parsed.templates);
  if (!res.ok) return reject(res.reason);
  renderTemplateList();
  const reissued = res.reissued ? `(그중 ${res.reissued}개는 같은 id인데 내용이 달라 새 id로 추가)` : '';
  const parts = [`${res.added}개 추가${reissued}`];
  if (res.skipped) parts.push(`이미 있는 ${res.skipped}개 건너뜀`);
  setStatus(
    `JSON 가져오기 완료 · ${file.name}: 파일의 템플릿 ${parsed.templates.length}개 중 ${parts.join(', ')}. 템플릿 ${res.before}개 → ${res.after}개.`,
    res.added ? 'ok' : 'info',
  );
}

// ---------- 다운로드 ----------

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// 만든 파일을 내려받게 한다 (PNG와 템플릿 JSON이 함께 쓴다).
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

el.download.addEventListener('click', async () => {
  el.download.disabled = true;
  try {
    const { blob, width, height, fontsOk } = await exportPng();
    const name = `hanjang-${state.ratio.replace(':', 'x')}-${timestamp()}.png`;
    saveBlob(blob, name);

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

  // 저장된 템플릿을 읽는다. 저장값이 없거나 망가져도 멈추지 않고 알림만 띄운다.
  const { notice } = Templates.loadTemplates();
  renderTemplateList();
  if (notice) setStatus(notice, 'warn');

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
        applyBackground(color) {
          state.background = color;
          el.bgColor.value = color;
          renderNow();
        },
        clearImage() {
          state.image?.bitmap.close?.();
          state.image = null;
          renderImageInfo();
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
