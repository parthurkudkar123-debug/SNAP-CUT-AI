export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_PIXELS = 10_000_000; // 10 megapixels

export interface ValidatedImageInfo {
  format: 'png' | 'jpeg' | 'webp';
  width: number;
  height: number;
  bytes: number;
  hasAlpha: boolean;
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>> 0
  );
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>> 0
  );
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length && offset + i < bytes.length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function parsePng(bytes: Uint8Array): ValidatedImageInfo {
  if (bytes.length < 33) throw new Error('MALFORMED_IMAGE');
  const ihdrLen = readU32BE(bytes, 8);
  if (ihdrLen !== 13 || asciiAt(bytes, 12, 4) !== 'IHDR') {
    throw new Error('MALFORMED_IMAGE');
  }
  const width = readU32BE(bytes, 16);
  const height = readU32BE(bytes, 20);
  const colorType = bytes[25];
  if (width === 0 || height === 0) throw new Error('MALFORMED_IMAGE');

  let hasAlpha = colorType === 4 || colorType === 6;
  let offset = 8;
  let foundIend = false;

  while (offset + 12 <= bytes.length) {
    const chunkLen = readU32BE(bytes, offset);
    const chunkType = asciiAt(bytes, offset + 4, 4);
    const nextOffset = offset + 12 + chunkLen;
    if (nextOffset > bytes.length) throw new Error('MALFORMED_IMAGE');

    // APNG animation control chunk
    if (chunkType === 'acTL') {
      throw new Error('ANIMATED_IMAGE_NOT_SUPPORTED');
    }
    if (chunkType === 'tRNS') {
      hasAlpha = true;
    }
    if (chunkType === 'IEND') {
      foundIend = true;
      break;
    }
    offset = nextOffset;
  }

  if (!foundIend) throw new Error('MALFORMED_IMAGE');

  return { format: 'png', width, height, bytes: bytes.byteLength, hasAlpha };
}

function parseJpeg(bytes: Uint8Array): ValidatedImageInfo {
  if (bytes.length < 4) throw new Error('MALFORMED_IMAGE');
  let offset = 2;
  let width = 0;
  let height = 0;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    // Standalone markers
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      if (marker === 0xd9) break;
      continue;
    }
    if (offset + 2 > bytes.length) throw new Error('MALFORMED_IMAGE');
    const segLen = readU16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) throw new Error('MALFORMED_IMAGE');

    // Start of Frame markers containing dimensions
    if (
      marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3 ||
      marker === 0xc5 || marker === 0xc6 || marker === 0xc7 || marker === 0xc9 ||
      marker === 0xca || marker === 0xcb || marker === 0xcd || marker === 0xce || marker === 0xcf
    ) {
      if (segLen < 7) throw new Error('MALFORMED_IMAGE');
      height = readU16BE(bytes, offset + 3);
      width = readU16BE(bytes, offset + 5);
      break;
    }

    // Start of Scan: image data follows without SOF means malformed
    if (marker === 0xda) break;
    offset += segLen;
  }

  if (width === 0 || height === 0) throw new Error('MALFORMED_IMAGE');
  return { format: 'jpeg', width, height, bytes: bytes.byteLength, hasAlpha: false };
}

function parseWebp(bytes: Uint8Array): ValidatedImageInfo {
  if (bytes.length < 20) throw new Error('MALFORMED_IMAGE');
  if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WEBP') {
    throw new Error('INVALID_IMAGE_FORMAT');
  }

  let offset = 12;
  let width = 0;
  let height = 0;
  let hasAlpha = false;

  while (offset + 8 <= bytes.length) {
    const chunkType = asciiAt(bytes, offset, 4);
    const chunkSize = readU32LE(bytes, offset + 4);
    const dataOffset = offset + 8;
    if (dataOffset + chunkSize > bytes.length) throw new Error('MALFORMED_IMAGE');

    if (chunkType === 'ANIM' || chunkType === 'ANMF') {
      throw new Error('ANIMATED_IMAGE_NOT_SUPPORTED');
    }
    if (chunkType === 'VP8X' && chunkSize >= 10) {
      const flags = bytes[dataOffset];
      if ((flags & 0x02) !== 0) throw new Error('ANIMATED_IMAGE_NOT_SUPPORTED');
      if ((flags & 0x10) !== 0) hasAlpha = true;
      width = readU24LE(bytes, dataOffset + 4) + 1;
      height = readU24LE(bytes, dataOffset + 7) + 1;
    } else if (chunkType === 'VP8L' && chunkSize >= 5 && width === 0) {
      if (bytes[dataOffset] !== 0x2f) throw new Error('MALFORMED_IMAGE');
      const bits = readU32LE(bytes, dataOffset + 1);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
      hasAlpha = ((bits >> 28) & 0x1) === 1;
    } else if (chunkType === 'VP8 ' && chunkSize >= 10 && width === 0) {
      if (bytes[dataOffset + 3] !== 0x9d || bytes[dataOffset + 4] !== 0x01 || bytes[dataOffset + 5] !== 0x2a) {
        throw new Error('MALFORMED_IMAGE');
      }
      width = (bytes[dataOffset + 6] | (bytes[dataOffset + 7] << 8)) & 0x3fff;
      height = (bytes[dataOffset + 8] | (bytes[dataOffset + 9] << 8)) & 0x3fff;
    } else if (chunkType === 'ALPH') {
      hasAlpha = true;
    }

    offset = dataOffset + chunkSize + (chunkSize % 2);
  }

  if (width === 0 || height === 0) throw new Error('MALFORMED_IMAGE');
  return { format: 'webp', width, height, bytes: bytes.byteLength, hasAlpha };
}

/**
 * Validates file signature (magic bytes), format, animation flags, byte size, and pixel dimensions.
 * Rejects SVG, GIF, APNG, animated WebP, malformed files, > 20 MB, and > 10 MP.
 */
export function validateImageBytes(bytes: Uint8Array): ValidatedImageInfo {
  if (bytes.byteLength === 0) throw new Error('MALFORMED_IMAGE');
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');

  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;

  // JPEG magic: FF D8 FF
  const isJpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  // WebP magic: RIFF....WEBP
  const isWebp =
    bytes.length >= 12 &&
    asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP';

  // Explicit GIF rejection message for clarity
  const isGif = bytes.length >= 6 && (asciiAt(bytes, 0, 6) === 'GIF87a' || asciiAt(bytes, 0, 6) === 'GIF89a');
  if (isGif) {
    throw new Error('ANIMATED_IMAGE_NOT_SUPPORTED');
  }

  let info: ValidatedImageInfo;
  if (isPng) {
    info = parsePng(bytes);
  } else if (isJpeg) {
    info = parseJpeg(bytes);
  } else if (isWebp) {
    info = parseWebp(bytes);
  } else {
    throw new Error('INVALID_IMAGE_FORMAT');
  }

  if (info.width * info.height > MAX_PIXELS) {
    throw new Error('IMAGE_TOO_MANY_PIXELS');
  }

  return info;
}
