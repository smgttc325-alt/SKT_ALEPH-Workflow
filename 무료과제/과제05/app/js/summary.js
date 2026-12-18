// 날씨 패킷: 일별 기록 요약 계산. 화면을 건드리지 않고 보여 줄 줄만 만든다.

import { shortDate } from './ui.js';

function fractionDigits(n) {
  const match = String(n).match(/\.(\d+)$/);
  return match ? match[1].length : 0;
}

// 부동소수 오차(예: 6.199999…)를 걷어 낸 뒤 자릿수에 맞춰 반올림한 글자를 돌려준다.
function fixed(x, decimals) {
  const f = 10 ** decimals;
  const scaled = Number((Math.abs(x) * f).toPrecision(12));
  const r = (Math.sign(x) * Math.round(scaled)) / f;
  return (Object.is(r, -0) ? 0 : r).toFixed(decimals);
}

// 기록 전체 → { state, lines }.
// state: 'ok' = lines 를 그대로 보여 준다, 'pending' = 아직 요약하지 않는 경우.
export function summarize(inputRows) {
  const rows = [...inputRows].sort((a, b) => a.record_date.localeCompare(b.record_date));
  if (rows.length !== 1) return { state: 'pending', lines: [] };

  const unit = rows[0].unit;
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
  return {
    state: 'ok',
    lines: [
      `기록 ${rows.length}건`,
      `최고 ${value(highest.normalized_value)} (${shortDate(highest.record_date)})`,
      `최저 ${value(lowest.normalized_value)} (${shortDate(lowest.record_date)})`,
      `평균 ${value(sum / rows.length)}`,
      '가장 큰 변화: 비교할 기록 없음',
    ],
  };
}
