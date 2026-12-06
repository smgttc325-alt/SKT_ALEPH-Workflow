// 미리보기와 다운로드가 함께 쓰는 단 하나의 그리기 함수.
// 같은 state와 같은 출력 크기를 넣으면 같은 그림이 나와야 한다 (T03-C11~C13).

export const FONT_FAMILY = 'Pretendard';

export function fontString(text) {
  return `${text.weight} ${text.size}px ${FONT_FAMILY}, sans-serif`;
}

export function renderScene(ctx, state, width, height) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = state.background;
  ctx.fillRect(0, 0, width, height);

  if (state.image) drawCover(ctx, state.image.bitmap, width, height);
  drawText(ctx, state.text, width, height);

  ctx.restore();
}

// 출력 영역을 빈틈없이 채우도록 늘리고, 넘치는 부분은 가운데 기준으로 잘라낸다.
function drawCover(ctx, image, W, H) {
  const iw = image.width;
  const ih = image.height;
  const scale = Math.max(W / iw, H / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

export function layoutText(ctx, text, W, H) {
  ctx.font = fontString(text);
  const maxWidth = (W * text.boxWidth) / 100;
  const lines = wrapLines(ctx, text.content, maxWidth);
  const lineHeight = text.size * text.lineHeight;
  const blockHeight = lines.length * lineHeight;
  return {
    lines,
    lineHeight,
    anchorX: (W * text.x) / 100,
    top: (H * text.y) / 100 - blockHeight / 2,
  };
}

function drawText(ctx, text, W, H) {
  if (text.content === '') return;
  const layout = layoutText(ctx, text, W, H);

  ctx.fillStyle = text.color;
  ctx.textAlign = text.align;
  ctx.textBaseline = 'middle';
  if (text.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = text.size * 0.18;
    ctx.shadowOffsetY = text.size * 0.04;
  }
  layout.lines.forEach((line, i) => {
    ctx.fillText(line, layout.anchorX, layout.top + layout.lineHeight * (i + 0.5));
  });
}

// 카드 1 범위: 직접 넣은 줄바꿈과 띄어쓰기 단위 줄바꿈.
// 띄어쓰기 없는 긴 덩어리를 글자 단위로 나누는 일과 이모지 처리는
// 카드 3에서 극단 입력 12건을 먼저 검사한 뒤 다룬다.
export function wrapLines(ctx, content, maxWidth) {
  const lines = [];
  for (const paragraph of content.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}
