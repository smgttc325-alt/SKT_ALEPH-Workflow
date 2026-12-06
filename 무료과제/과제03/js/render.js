// 미리보기와 다운로드가 함께 쓰는 단 하나의 그리기 함수.
// 같은 state와 같은 출력 크기를 넣으면 같은 그림이 나와야 한다 (T03-C11~C13).

export const FONT_FAMILY = 'Pretendard';
// Pretendard에 없는 이모지는 운영체제의 컬러 이모지 글꼴로 그린다 (Windows · macOS/iOS · Android/Linux 순).
const EMOJI_FALLBACK = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"';

export function fontString(text) {
  return `${text.weight} ${text.size}px ${FONT_FAMILY}, ${EMOJI_FALLBACK}, sans-serif`;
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

// 줄바꿈: 직접 넣은 줄바꿈(\n)을 지키고, 띄어쓰기 단위로 먼저 나눈다.
// 한 덩어리가 기준 폭보다 길면(띄어쓰기 없는 URL, 이어 쓴 이모지 등) 글자 단위로 나눈다 (카드 3 E09·E10).
// 글자 단위는 Intl.Segmenter의 그래핌이라 조합 이모지(가족·국기·피부색)와 한글이 반쪽으로 잘리지 않는다.
const SEGMENTER = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;

function splitGraphemes(s) {
  return SEGMENTER ? Array.from(SEGMENTER.segment(s), (x) => x.segment) : Array.from(s);
}

export function wrapLines(ctx, content, maxWidth) {
  const fits = (s) => ctx.measureText(s).width <= maxWidth;
  const lines = [];
  for (const paragraph of content.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      if (fits(word)) {
        line = word;
        continue;
      }
      for (const g of splitGraphemes(word)) {
        if (line && !fits(line + g)) {
          lines.push(line);
          line = g;
        } else {
          line += g;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

// 글자 잉크가 출력 영역 밖으로 나간 양(px, 방향별). 넘침 경고에만 쓰고 그림은 바꾸지 않는다 (학생 결정: 경고만 표시).
export function measureOverflow(ctx, text, W, H) {
  const out = { top: 0, bottom: 0, left: 0, right: 0 };
  if (text.content.trim() === '') return out;
  ctx.save();
  const layout = layoutText(ctx, text, W, H);
  ctx.textAlign = text.align;
  ctx.textBaseline = 'middle';
  layout.lines.forEach((line, i) => {
    if (line.trim() === '') return;
    const m = ctx.measureText(line);
    const y = layout.top + layout.lineHeight * (i + 0.5);
    out.left = Math.max(out.left, m.actualBoundingBoxLeft - layout.anchorX);
    out.right = Math.max(out.right, layout.anchorX + m.actualBoundingBoxRight - W);
    out.top = Math.max(out.top, m.actualBoundingBoxAscent - y);
    out.bottom = Math.max(out.bottom, y + m.actualBoundingBoxDescent - H);
  });
  ctx.restore();
  for (const k of Object.keys(out)) out[k] = Math.max(0, Math.round(out[k]));
  return out;
}
