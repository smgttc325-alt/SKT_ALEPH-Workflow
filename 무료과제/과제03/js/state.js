// 편집 상태 하나와 그 값의 범위.
// 위치는 출력 이미지 대비 %(0~100), 글자 크기는 출력 픽셀이다.
// 픽셀 좌표로 바꾸는 일은 render.js의 renderScene() 안에서만 한다.

// 비율별 출력 크기. 미리보기 캔버스의 내부 크기와 다운로드 파일 크기가 모두 이 값이다.
export const OUTPUT_SIZES = {
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '9:16': { width: 1080, height: 1920 },
};

export const RATIOS = Object.keys(OUTPUT_SIZES);

export const LIMITS = {
  pos: { min: 0, max: 100 },
  size: { min: 16, max: 240 },
};

export const TEXT_COLORS = ['#ffffff', '#111111', '#ffd166', '#ef476f', '#06d6a0', '#118ab2'];

export function createDefaultState() {
  return {
    ratio: '1:1',
    background: '#2b2d42',
    // { bitmap, name, format: 'png'|'jpeg', width, height, bytes } 또는 null
    image: null,
    text: {
      content: '오늘의 한 문장을\n여기에 적어 보세요',
      x: 50,
      y: 50,
      size: 72,
      color: '#ffffff',
      align: 'center', // 'left' | 'center' | 'right'
      weight: 700, // 400 | 700
      shadow: true,
      lineHeight: 1.35,
      boxWidth: 84, // 줄바꿈 기준 폭: 출력 가로 대비 %
    },
  };
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
