// 날씨 패킷: 화면 조각 (실제 영역과 합성 재생 영역이 같이 쓴다).

import { formatKst, toDate } from './core.js';
import { describeFailure } from './messages.js';

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function announce(text) {
  document.getElementById('status-msg').textContent = text;
}

// 출처 시각이 없으면 조회 시각으로 채우지 않고 "없음"이라고 쓴다.
export function timeCell(iso, { seconds = false } = {}) {
  if (iso === null) return el('span', { class: 'muted', text: '출처 시각 없음 (응답에 시각이 없었습니다)' });
  return el('span', {}, formatKst(iso, { seconds }), ' ', el('code', { text: iso }));
}

export function badge(status, busy) {
  if (busy) return el('span', { class: 'badge badge-wait', text: '조회 중' });
  if (!status) return el('span', { class: 'badge badge-wait', text: '아직 조회 전' });
  if (status.freshness === 'fresh') return el('span', { class: 'badge badge-fresh', text: '최신 (fresh)' });
  return el('span', { class: 'badge badge-stale', text: `오래된 값 (stale) · ${status.error_code}` });
}

export function valueHead(reading, status, emptyText) {
  if (!reading) return el('div', { class: 'now-value empty', text: emptyText });
  return el('div', { class: `now-value${status && status.freshness === 'stale' ? ' is-stale' : ''}` },
    el('span', { class: 'num', text: String(reading.normalized_value) }),
    el('span', { class: 'unit', text: reading.unit }),
  );
}

// 실패 상자: 유형별 제목·설명·할 일, 실패 코드, 마지막 정상값의 stale 표시
export function failureBox(run, reading, ctx = {}) {
  const f = describeFailure(run, ctx);
  return el('div', { class: 'failure', role: 'alert', 'data-error-code': run.error_code },
    el('strong', { text: f.title }),
    el('p', { text: f.desc }),
    el('p', {}, el('b', { text: '할 일: ' }), f.action),
    el('p', { class: 'muted' },
      `실패 코드 ${run.error_code}`,
      run.http_status ? ` · HTTP ${run.http_status}` : '',
      run.retry_after_seconds !== null && run.retry_after_seconds !== undefined ? ` · Retry-After ${run.retry_after_seconds}초` : '',
      run.attempted_at ? ` · 시도 ${formatKst(run.attempted_at, { seconds: true })}` : '',
    ),
    run.detail ? el('p', { class: 'muted' }, '세부: ', el('code', { text: run.detail })) : null,
    reading
      ? el('p', { class: 'stale-note' }, `위 값은 오래된 값입니다 · 마지막 정상 조회 ${formatKst(reading.fetched_at, { seconds: true })}`)
      : el('p', { class: 'stale-note', text: '아직 받은 정상값이 없어 보여 줄 값이 없습니다.' }),
  );
}

// Retry-After 가 끝나는 시각 (없으면 null)
export function retryReadyAt(run) {
  if (!run || run.error_code !== 'rate_limit' || !run.retry_after_seconds || !run.attempted_at) return null;
  return new Date(toDate(run.attempted_at).getTime() + run.retry_after_seconds * 1000);
}

export function shortDate(date) {
  return `${date.slice(5, 7)}/${date.slice(8, 10)}`;
}

// 변화값 문구: "직전 기록(12/08) 대비 +1.2 °C (증가)"
export function deltaText(cmp) {
  if (cmp.state === 'insufficient') return '비교할 기록 없음 (첫 기록)';
  if (cmp.state === 'unit_mismatch') return `단위가 달라 비교하지 않음 (직전 기록 ${shortDate(cmp.previous_date)})`;
  const sign = cmp.signed > 0 ? '+' : cmp.signed < 0 ? '-' : '';
  const word = cmp.direction === 'increase' ? '증가' : cmp.direction === 'decrease' ? '감소' : '변화 없음';
  return `직전 기록(${shortDate(cmp.previous_date)}) 대비 ${sign}${cmp.magnitude.toFixed(cmp.decimals)} ${cmp.unit} (${word})`;
}
