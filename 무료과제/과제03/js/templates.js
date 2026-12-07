// 템플릿 저장소 (카드 4: T03-C17~C21).
// localStorage 키 하나에 { version, templates: [...] }로 저장한다.
// 템플릿은 id(crypto.randomUUID)로만 찾는다. 배열 위치를 식별자로 쓰지 않는다.
// 바꿀 때마다 새 목록을 만들어 먼저 저장해 보고, 저장에 성공했을 때만 메모리 목록을 바꾼다.
// 그래서 화면 목록은 언제나 저장된 데이터와 같다.
//
// 담는 값 (학생 결정: 이미지 빼고 전부)
// { id, name, ratio, background,
//   text: { content, x, y, size, color, align, weight, shadow, lineHeight, boxWidth },
//   createdAt, updatedAt }

import { RATIOS, LIMITS } from './state.js';

export const STORAGE_KEY = 'hanjang.templates';
export const BACKUP_KEY = 'hanjang.templates.backup';
export const STORE_VERSION = 1;
export const NAME_MAX = 40;

const HEX = /^#[0-9a-f]{6}$/i;
const ALIGNS = ['left', 'center', 'right'];
const WEIGHTS = [400, 700];
const RANGES = {
  x: LIMITS.pos,
  y: LIMITS.pos,
  size: LIMITS.size,
  lineHeight: { min: 0.8, max: 3 },
  boxWidth: { min: 10, max: 100 },
};

let templates = [];

// ---------- 검사 ----------

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isDate = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

// 템플릿 하나를 검사해 틀린 점을 사람이 읽을 문장으로 돌려준다. 빈 배열이면 통과.
// label 예: "2번째 템플릿"
// 영문 항목 이름 뒤에 조사(이/가)를 바로 붙이면 틀리기 쉬워서 "○○ 항목", "○○ 값"으로 쓴다.
const shown = (v) => {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > 30 ? `${s.slice(0, 30)}…` : s;
};

export function validateTemplate(t, label = '템플릿') {
  const errors = [];
  if (!t || typeof t !== 'object' || Array.isArray(t)) return [`${label}이 { } 객체가 아닙니다.`];
  const need = (key, ok, what) => {
    if (!(key in t)) errors.push(`${label}에 ${key} 항목이 없습니다.`);
    else if (!ok(t[key])) errors.push(`${label}의 ${key} 값이 올바르지 않습니다: ${shown(t[key])} (${what}만 가능).`);
  };
  need('id', (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 100, '1~100자 문자열');
  need('name', (v) => typeof v === 'string' && v.trim() !== '' && v.trim().length <= NAME_MAX, `1~${NAME_MAX}자 문자열`);
  need('ratio', (v) => RATIOS.includes(v), `${RATIOS.join(' · ')} 중 하나`);
  need('background', (v) => typeof v === 'string' && HEX.test(v), '#rrggbb 색상값');
  need('createdAt', isDate, '날짜 문자열');
  need('updatedAt', isDate, '날짜 문자열');
  if (!('text' in t)) {
    errors.push(`${label}에 text 항목이 없습니다.`);
  } else if (!t.text || typeof t.text !== 'object' || Array.isArray(t.text)) {
    errors.push(`${label}의 text 값이 { } 객체가 아닙니다.`);
  } else {
    const x = t.text;
    const needText = (key, ok, what) => {
      if (!(key in x)) errors.push(`${label}의 text에 ${key} 항목이 없습니다.`);
      else if (!ok(x[key])) errors.push(`${label}의 text.${key} 값이 올바르지 않습니다: ${shown(x[key])} (${what}만 가능).`);
    };
    needText('content', (v) => typeof v === 'string', '문자열');
    for (const [key, r] of Object.entries(RANGES)) needText(key, (v) => isNum(v) && v >= r.min && v <= r.max, `${r.min}~${r.max} 사이 숫자`);
    needText('color', (v) => typeof v === 'string' && HEX.test(v), '#rrggbb 색상값');
    needText('align', (v) => ALIGNS.includes(v), `${ALIGNS.join(' · ')} 중 하나`);
    needText('weight', (v) => WEIGHTS.includes(v), `${WEIGHTS.join(' · ')} 중 하나`);
    needText('shadow', (v) => typeof v === 'boolean', 'true 또는 false');
  }
  return errors;
}

// 목록 전체 검사: 항목마다 검사하고 id가 겹치는지도 본다.
export function validateList(list) {
  if (!Array.isArray(list)) return { valid: [], errors: ['templates 값이 [ ] 배열이 아닙니다.'] };
  const errors = [];
  const valid = [];
  const seen = new Set();
  list.forEach((t, i) => {
    const label = `${i + 1}번째 템플릿`;
    const errs = validateTemplate(t, label);
    if (!errs.length && seen.has(t.id)) errs.push(`${label}의 id가 앞의 템플릿과 같습니다.`);
    if (errs.length) errors.push(...errs);
    else {
      seen.add(t.id);
      valid.push(t);
    }
  });
  return { valid, errors };
}

// ---------- 저장소 읽기·쓰기 ----------

function tryWrite(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORE_VERSION, templates: list }));
    return { ok: true };
  } catch (err) {
    const full = err && (err.name === 'QuotaExceededError' || err.code === 22);
    return { ok: false, reason: full ? '브라우저 저장 공간이 가득 찼습니다.' : '브라우저가 저장을 허용하지 않습니다(사생활 보호 모드 등).' };
  }
}

function backupRaw(raw) {
  try {
    localStorage.setItem(BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

// 시작할 때 한 번 부른다. 저장값이 없거나 망가져도 멈추지 않고, 쓸 수 있는 만큼으로 시작하며 알림 문장을 돌려준다.
export function loadTemplates() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    templates = [];
    return { templates: list(), notice: '브라우저가 저장소를 열어 주지 않아 템플릿 없이 시작합니다. 이번 창에서 저장한 템플릿은 새로고침하면 사라질 수 있습니다.' };
  }
  if (raw === null) {
    templates = [];
    return { templates: list(), notice: null };
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    templates = [];
    const kept = backupRaw(raw);
    return { templates: list(), notice: `저장된 템플릿을 읽을 수 없어(JSON 형식 오류) 빈 목록으로 시작합니다.${kept ? ` 원래 내용은 ${BACKUP_KEY}에 보관했습니다.` : ''}` };
  }

  if (!data || typeof data !== 'object' || data.version !== STORE_VERSION || !Array.isArray(data.templates)) {
    templates = [];
    const kept = backupRaw(raw);
    return { templates: list(), notice: `저장된 템플릿의 형식(version ${STORE_VERSION}, templates 배열)이 맞지 않아 빈 목록으로 시작합니다.${kept ? ` 원래 내용은 ${BACKUP_KEY}에 보관했습니다.` : ''}` };
  }

  const { valid, errors } = validateList(data.templates);
  templates = valid;
  if (!errors.length) return { templates: list(), notice: null };
  // 저장소는 여기서 고치지 않는다. 사용자가 다음에 템플릿을 바꿀 때 쓸 수 있는 목록으로 저장된다.
  const kept = backupRaw(raw);
  return {
    templates: list(),
    notice: `저장된 템플릿 ${data.templates.length}개 중 ${data.templates.length - valid.length}개가 형식에 맞지 않아 뺐습니다 (${errors[0].replace(/\.$/, '')}${errors.length > 1 ? ` 외 ${errors.length - 1}건` : ''}).${kept ? ` 원래 내용은 ${BACKUP_KEY}에 보관했습니다.` : ''}`,
  };
}

// ---------- 목록과 CRUD ----------

const copy = (t) => ({ ...t, text: { ...t.text } });

export function list() {
  return templates.map(copy);
}

export function getTemplate(id) {
  const t = templates.find((x) => x.id === id);
  return t ? copy(t) : null;
}

// 편집 상태에서 템플릿에 담을 값만 고른다 (이미지는 담지 않는다).
export function snapshotOf(state) {
  const t = state.text;
  return {
    ratio: state.ratio,
    background: state.background,
    text: {
      content: t.content,
      x: t.x,
      y: t.y,
      size: t.size,
      color: t.color,
      align: t.align,
      weight: t.weight,
      shadow: t.shadow,
      lineHeight: t.lineHeight,
      boxWidth: t.boxWidth,
    },
  };
}

// 편집 상태가 템플릿과 같은지 (불러온 뒤 고친 내용이 있는지 보여 줄 때 쓴다).
export function sameAsState(t, state) {
  const s = snapshotOf(state);
  return s.ratio === t.ratio && s.background === t.background && Object.keys(s.text).every((k) => s.text[k] === t.text[k]);
}

export function cleanName(name) {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

function nextDefaultName() {
  const names = new Set(templates.map((t) => t.name));
  for (let n = templates.length + 1; ; n++) if (!names.has(`템플릿 ${n}`)) return `템플릿 ${n}`;
}

function commit(next) {
  const { valid, errors } = validateList(next);
  if (errors.length) return { ok: false, reason: errors[0] };
  const res = tryWrite(valid);
  if (!res.ok) return res;
  templates = valid;
  return { ok: true };
}

export function createTemplate(name, state) {
  const now = new Date().toISOString();
  const t = { id: crypto.randomUUID(), name: cleanName(name) || nextDefaultName(), ...snapshotOf(state), createdAt: now, updatedAt: now };
  const res = commit([...templates, t]);
  return res.ok ? { ok: true, template: copy(t) } : res;
}

export function overwriteTemplate(id, state) {
  const old = templates.find((x) => x.id === id);
  if (!old) return { ok: false, reason: '그 템플릿을 찾을 수 없습니다. 다른 창에서 지웠을 수 있습니다.' };
  const t = { ...old, ...snapshotOf(state), updatedAt: new Date().toISOString() };
  const res = commit(templates.map((x) => (x.id === id ? t : x)));
  return res.ok ? { ok: true, template: copy(t) } : res;
}

export function renameTemplate(id, name) {
  const old = templates.find((x) => x.id === id);
  if (!old) return { ok: false, reason: '그 템플릿을 찾을 수 없습니다. 다른 창에서 지웠을 수 있습니다.' };
  const clean = cleanName(name);
  if (!clean) return { ok: false, reason: '이름이 비어 있습니다.' };
  const t = { ...old, name: clean, updatedAt: new Date().toISOString() };
  const res = commit(templates.map((x) => (x.id === id ? t : x)));
  return res.ok ? { ok: true, template: copy(t) } : res;
}

export function deleteTemplate(id) {
  const old = templates.find((x) => x.id === id);
  if (!old) return { ok: false, reason: '그 템플릿을 찾을 수 없습니다. 다른 창에서 지웠을 수 있습니다.' };
  const res = commit(templates.filter((x) => x.id !== id));
  return res.ok ? { ok: true, template: copy(old) } : res;
}

// ---------- JSON 내보내기·가져오기 (카드 5: T03-C22~C24) ----------
// 파일 형식: { app: "hanjang", version: 1, exportedAt, templates: [...] }
// 가져오기 순서: JSON.parse → 파일 전체 검사 → 모두 통과했을 때만 합친 목록을 한 번에 저장.
// 하나라도 틀리면 저장소와 화면 목록을 건드리지 않는다.

export const APP_ID = 'hanjang';
export const IMPORT_MAX_BYTES = 1024 * 1024;
export const IMPORT_MAX_TEMPLATES = 200;
const TEXT_KEYS = ['content', 'x', 'y', 'size', 'color', 'align', 'weight', 'shadow', 'lineHeight', 'boxWidth'];

export function exportData() {
  return { app: APP_ID, version: STORE_VERSION, exportedAt: new Date().toISOString(), templates: list() };
}

// 검사를 통과한 템플릿에서 아는 필드만 골라 새 객체로 만든다 (파일에 섞인 다른 값은 저장하지 않는다).
function pick(t) {
  const text = {};
  for (const k of TEXT_KEYS) text[k] = t.text[k];
  return { id: t.id, name: cleanName(t.name), ratio: t.ratio, background: t.background, text, createdAt: t.createdAt, updatedAt: t.updatedAt };
}

// 만든 때·고친 때를 빼고 내용이 같은지.
function sameContent(a, b) {
  return a.name === b.name && a.ratio === b.ratio && a.background === b.background && TEXT_KEYS.every((k) => a.text[k] === b.text[k]);
}

// 파일 내용(문자열)을 읽어 검사한다. 저장은 하지 않는다.
// 돌려주는 값: { ok: true, templates } 또는 { ok: false, errors: [사람이 읽을 문장...] }
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`JSON 구문 오류가 있어 읽을 수 없습니다 (${err.message}).`] };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['파일의 맨 바깥이 { } 객체가 아닙니다.'] };
  }
  const errors = [];
  if (!('app' in data)) errors.push(`app 항목이 없습니다 (이 도구에서 내보낸 파일은 "${APP_ID}").`);
  else if (data.app !== APP_ID) errors.push(`app 값이 올바르지 않습니다: ${shown(data.app)} (이 도구의 파일은 "${APP_ID}"). 다른 도구의 파일일 수 있습니다.`);
  if (!('version' in data)) errors.push('version 항목이 없습니다.');
  else if (data.version !== STORE_VERSION) errors.push(`version 값이 올바르지 않습니다: ${shown(data.version)} (지원하는 값은 ${STORE_VERSION}).`);
  if (!('templates' in data)) errors.push('templates 항목이 없습니다.');
  else if (!Array.isArray(data.templates)) errors.push('templates 값이 [ ] 배열이 아닙니다.');
  else if (data.templates.length > IMPORT_MAX_TEMPLATES) errors.push(`템플릿이 ${data.templates.length}개로 한 번에 가져올 수 있는 ${IMPORT_MAX_TEMPLATES}개를 넘습니다.`);
  else errors.push(...validateList(data.templates).errors);
  if (errors.length) return { ok: false, errors };
  return { ok: true, templates: data.templates.map(pick) };
}

// 검사를 통과한 템플릿을 지금 목록 뒤에 합친다 (학생 결정: 합치기, 중복은 건너뜀).
// 같은 id·같은 내용이면 건너뛰고, 같은 id·다른 내용이면 새 id로 따로 추가한다. 저장은 한 번만 한다.
export function importTemplates(incoming) {
  const before = templates.length;
  const next = [...templates];
  let added = 0;
  let skipped = 0;
  let reissued = 0;
  for (const item of incoming) {
    let t = item;
    const existing = next.find((x) => x.id === t.id);
    if (existing && sameContent(existing, t)) {
      skipped += 1;
      continue;
    }
    if (existing) {
      t = { ...t, text: { ...t.text }, id: crypto.randomUUID() };
      reissued += 1;
    }
    next.push(t);
    added += 1;
  }
  if (added === 0) return { ok: true, before, after: before, added, skipped, reissued };
  const res = commit(next);
  if (!res.ok) return { ...res, before, after: before };
  return { ok: true, before, after: templates.length, added, skipped, reissued };
}
