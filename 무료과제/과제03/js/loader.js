// 이미지 파일 검사와 디코딩.
// 확장자만 믿지 않는다: 형식(MIME·확장자) → 파일 앞부분 시그니처 → 실제 디코딩 → 해상도 상한.
// 이 함수는 상태를 바꾸지 않는다. 결과만 돌려주고, 교체는 호출한 쪽이 성공했을 때만 한다 (T03-C09).

export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_SIDE = 12000;
export const MAX_PIXELS = 40_000_000;

const FORMAT_NAMES = {
  png: 'PNG',
  jpeg: 'JPEG',
  gif: 'GIF',
  webp: 'WebP',
  bmp: 'BMP',
  svg: 'SVG',
  heic: 'HEIC',
  avif: 'AVIF',
  tiff: 'TIFF',
  pdf: 'PDF',
  ico: 'ICO',
};

const EXT_TO_FORMAT = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  jfif: 'jpeg',
  gif: 'gif',
  webp: 'webp',
  bmp: 'bmp',
  svg: 'svg',
  heic: 'heic',
  heif: 'heic',
  avif: 'avif',
  tif: 'tiff',
  tiff: 'tiff',
  pdf: 'pdf',
  ico: 'ico',
};

const SUPPORTED_TEXT = 'PNG 또는 JPEG 파일만 불러올 수 있습니다.';

export function formatName(format) {
  return FORMAT_NAMES[format] ?? format.toUpperCase();
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

function extensionOf(name) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

// 파일 이름과 브라우저가 알려 준 MIME으로 "주장하는" 형식을 구한다.
export function declaredFormat(file) {
  const type = (file.type || '').toLowerCase();
  if (type === 'image/png') return 'png';
  if (type === 'image/jpeg' || type === 'image/jpg' || type === 'image/pjpeg') return 'jpeg';
  return EXT_TO_FORMAT[extensionOf(file.name)] ?? null;
}

// 파일 앞부분 바이트로 실제 형식을 알아낸다.
export function sniffFormat(bytes) {
  const b = bytes;
  const ascii = (offset, length) => String.fromCharCode(...b.slice(offset, offset + length));
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(0, 2) === 'BM') return 'bmp';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (brand.startsWith('avi')) return 'avif';
    if (/^(hei|hev|mif1|msf1)/.test(brand)) return 'heic';
  }
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)) return 'tiff';
  if (ascii(0, 4) === '%PDF') return 'pdf';
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && b[3] === 0x00) return 'ico';
  const head = new TextDecoder('utf-8').decode(b).replace(/^﻿/, '').trimStart().toLowerCase();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'svg';
  return null;
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    // 최신 브라우저는 사진의 회전 정보(EXIF Orientation)를 기본으로 반영한다.
    return createImageBitmap(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function fail(reason) {
  return { ok: false, reason };
}

export async function readImageFile(file) {
  if (!file) return fail('선택된 파일이 없습니다.');
  if (file.size === 0) return fail('빈 파일(0바이트)입니다.');
  if (file.size > MAX_BYTES) {
    return fail(`파일이 너무 큽니다(${formatBytes(file.size)}). ${formatBytes(MAX_BYTES)} 이하만 불러올 수 있습니다.`);
  }

  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const actual = sniffFormat(head);
  const declared = declaredFormat(file);

  if (actual !== 'png' && actual !== 'jpeg') {
    if (actual) return fail(`${formatName(actual)} 형식은 지원하지 않습니다. ${SUPPORTED_TEXT}`);
    if (declared === 'png' || declared === 'jpeg') {
      return fail(`확장자는 ${formatName(declared)}이지만 내용이 ${formatName(declared)} 이미지가 아닙니다. 손상되었거나 다른 종류의 파일입니다.`);
    }
    const ext = extensionOf(file.name);
    return fail(`이미지 파일이 아니거나 지원하지 않는 형식입니다${ext ? ` (.${ext})` : ''}. ${SUPPORTED_TEXT}`);
  }

  if (declared && declared !== actual) {
    return fail(`파일 이름은 ${formatName(declared)}인데 실제 내용은 ${formatName(actual)}입니다. 확장자를 내용에 맞게 바꾼 뒤 다시 불러오세요.`);
  }

  let bitmap;
  try {
    bitmap = await decode(file);
  } catch {
    return fail(`${formatName(actual)} 파일이 손상되어 이미지를 읽을 수 없습니다.`);
  }

  const { width, height } = bitmap;
  if (!width || !height) {
    bitmap.close?.();
    return fail('이미지 크기를 읽을 수 없습니다.');
  }
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    bitmap.close?.();
    return fail(`해상도가 너무 큽니다(${width}×${height}). 가로·세로 ${MAX_SIDE}px, 전체 ${MAX_PIXELS / 10_000}만 화소 이하만 불러올 수 있습니다.`);
  }

  return {
    ok: true,
    image: { bitmap, name: file.name, format: actual, width, height, bytes: file.size },
  };
}
