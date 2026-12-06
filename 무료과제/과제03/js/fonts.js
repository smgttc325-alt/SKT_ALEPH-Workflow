// Pretendard가 실제로 로딩됐는지 확인한다.
// 캔버스는 글꼴이 준비되기 전에 그리면 대체 글꼴로 그려 버리므로,
// 다운로드 직전과 첫 화면에서 이 함수를 기다린다 (카드 2 막히는 지점: 글꼴 로딩 완료 후 저장).

import { FONT_FAMILY } from './render.js';

const WEIGHTS = [400, 700];
const SAMPLE = '가A1';

export async function ensureFonts() {
  if (!document.fonts) return false;
  try {
    await Promise.all(WEIGHTS.map((w) => document.fonts.load(`${w} 40px ${FONT_FAMILY}`, SAMPLE)));
    return WEIGHTS.every((w) => document.fonts.check(`${w} 40px ${FONT_FAMILY}`, SAMPLE));
  } catch {
    return false;
  }
}
