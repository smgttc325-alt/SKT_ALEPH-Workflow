// 날씨 패킷: 일별 기록 요약 계산. 화면을 건드리지 않고 보여 줄 줄만 만든다.

import { shortDate } from './ui.js';

function fractionDigits(n) {
  const match = String(n).match(/\.(\d+)$/);
  return match ? match[1].length : 0;
}

// 부동소수 오차(예: 6.199999…)를 걷어 낸 뒤 자릿수에 맞춰 반올림한 글자를 돌려준다.
function roundTo(x, decimals) {
  const f = 10 ** decimals;
  const scaled = Number((Math.abs(x) * f).toPrecision(12));
  const r = (Math.sign(x) * Math.round(scaled)) / f;
  return Object.is(r, -0) ? 0 : r;
}

function fixed(x, decimals) {
  return roundTo(x, decimals).toFixed(decimals);
}

// 직전 기록 대비 변화 중 절댓값이 가장 큰 것. 절댓값이 같으면 먼저 나온 것. 기록이 1건이면 null.
function largestChange(rows, decimals) {
  let best = null;
  for (let i = 1; i < rows.length; i += 1) {
    const signed = roundTo(rows[i].normalized_value - rows[i - 1].normalized_value, decimals);
    if (!best || Math.abs(signed) > Math.abs(best.signed)) {
      best = { signed, from: rows[i - 1].record_date, to: rows[i].record_date };
    }
  }
  return best;
}

// 기록 전체 → { state, lines }.
// state: 'ok' = lines 를 그대로 보여 준다, 'mixed_units' = 단위가 섞여 계산하지 않는다,
// 'pending' = 아직 요약하지 않는 경우.
export function summarize(inputRows) {
  const rows = [...inputRows].sort((a, b) => a.record_date.localeCompare(b.record_date));
  if (rows.length === 0) return { state: 'pending', lines: [] };

  const unit = rows[0].unit;
  if (rows.some((r) => r.unit !== unit)) return { state: 'mixed_units', lines: [] };
  const decimals = Math.max(1, ...rows.map((r) => fractionDigits(r.normalized_value)));
  // 같은 값이 여러 날이면 가장 이른 날짜가 남는다 (날짜순이라 먼저 나온 것을 유지).
  let highest = rows[0];
  let lowest = rows[0];
  let sum = 0;
  for (const r of rows) {
    if (r.normalized_value > highest.normalized_value) highest = r;
    if (r.normalized_value < lowest.normalized_value) lowest = r;
    sum += r.normalized_value;
  }
  const value = (x) => `${fixed(x, decimals)} ${unit}`;
  const change = largestChange(rows, decimals);
  let changeLine;
  if (!change) changeLine = '가장 큰 변화: 비교할 기록 없음';
  else if (change.signed === 0) changeLine = `가장 큰 변화 ${value(0)} (변화 없음)`;
  else changeLine = `가장 큰 변화 ${change.signed > 0 ? '+' : '-'}${value(Math.abs(change.signed))} (${shortDate(change.from)} → ${shortDate(change.to)})`;
  return {
    state: 'ok',
    lines: [
      `기록 ${rows.length}건`,
      `최고 ${value(highest.normalized_value)} (${shortDate(highest.record_date)})`,
      `최저 ${value(lowest.normalized_value)} (${shortDate(lowest.record_date)})`,
      `평균 ${value(sum / rows.length)}`,
      changeLine,
    ],
  };
}
