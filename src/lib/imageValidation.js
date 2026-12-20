export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_PIXELS = 10_000_000; // 10 megapixels
export const ACCEPTED_EXTENSIONS = '.png,.jpg,.jpeg,.webp';

function asciiAt(bytes, offset, length) {
  let out = '';
  for (let i = 0; i < length && offset + i < bytes.length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function readU32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>> 0
  );
}

function readU32LE(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>> 0
  );
}

function hasApngChunk(bytes) {
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const chunkLen = readU32BE(bytes, offset);
    const chunkType = asciiAt(bytes, offset + 4, 4);
    if (chunkType === 'acTL') return true;
    if (chunkType === 'IEND') break;
    const next = offset + 12 + chunkLen;
    if (next <= offset || next > bytes.length) break;
    offset = next;
  }
  return false;
}

function hasAnimatedWebpChunk(bytes) {
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkType = asciiAt(bytes, offset, 4);
    const chunkSize = readU32LE(bytes, offset + 4);
    if (chunkType === 'ANIM' || chunkType === 'ANMF') return true;
    if (chunkType === 'VP8X' && chunkSize >= 1 && offset + 8 < bytes.length) {
      if ((bytes[offset + 8] & 0x02) !== 0) return true;
    }
    const next = offset + 8 + chunkSize + (chunkSize % 2);
    if (next <= offset || next > bytes.length) break;
    offset = next;
  }
  return false;
}

export function sanitizeBaseFilename(name) {
  if (!name || typeof name !== 'string') return 'image';
  const stripped = name
    .replace(/[/\\]/g, '')
    .replace(/\.(png|jpe?g|webp)$/i, '')
    .replace(/[^\w.\- ()]/g, '_')
    .trim()
    .slice(0, 80);
  return stripped || 'image';
}

function decodeDimensions(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      URL.revokeObjectURL(url);
      if (width > 0 && height > 0) {
        resolve({ width, height });
      } else {
        reject(new Error('Could not read image dimensions.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The image file appears corrupted or unreadable. Export a fresh PNG, JPEG, or WebP file and try again.'));
    };
    img.src = url;
  });
}

/**
 * Browser-side validation for immediate feedback.
 * Does NOT replace server-side signature, animation, size, and pixel validation.
 */
export async function validateImageFileClient(file) {
  if (!file) {
    return { ok: false, message: 'Select a PNG, JPEG, or WebP image file to continue.' };
  }

  if (file.size === 0) {
    return { ok: false, message: 'The selected file is empty. Choose a valid PNG, JPEG, or WebP image.' };
  }

  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      message: 'This file is larger than 20 MB. Compress or resize the image below 20 MB and try again.',
    };
  }

  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.svg') || file.type === 'image/svg+xml') {
    return {
      ok: false,
      message: 'SVG files are not supported. Export your artwork as a static PNG, JPEG, or WebP image and upload it again.',
    };
  }

  if (lowerName.endsWith('.gif') || file.type === 'image/gif') {
    return {
      ok: false,
      message: 'Animated GIF files are not supported. Upload a single static PNG, JPEG, or WebP image.',
    };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;

  const isJpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  const isWebp =
    bytes.length >= 12 &&
    asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP';

  const isGif =
    bytes.length >= 6 &&
    (asciiAt(bytes, 0, 6) === 'GIF87a' || asciiAt(bytes, 0, 6) === 'GIF89a');

  if (isGif) {
    return {
      ok: false,
      message: 'Animated GIF files are not supported. Upload a static PNG, JPEG, or WebP image.',
    };
  }

  let format = null;
  if (isPng) {
    if (hasApngChunk(bytes)) {
      return {
        ok: false,
        message: 'Animated PNG (APNG) files are not supported. Export a static PNG frame and try again.',
      };
    }
    format = 'png';
  } else if (isJpeg) {
    format = 'jpeg';
  } else if (isWebp) {
    if (hasAnimatedWebpChunk(bytes)) {
      return {
        ok: false,
        message: 'Animated WebP files are not supported. Export a static WebP, PNG, or JPEG image and try again.',
      };
    }
    format = 'webp';
  } else {
    return {
      ok: false,
      message: 'Only static PNG, JPEG, and WebP images are accepted. Convert your file to one of these formats and try again.',
    };
  }

  let dimensions;
  try {
    dimensions = await decodeDimensions(file);
  } catch (err) {
    return {
      ok: false,
      message: err.message || 'The image file could not be decoded. Export a fresh file and try again.',
    };
  }

  if (dimensions.width * dimensions.height > MAX_PIXELS) {
    return {
      ok: false,
      message: `This image is ${dimensions.width} × ${dimensions.height} (${(
        (dimensions.width * dimensions.height) /
        1_000_000
      ).toFixed(1)} MP), which exceeds the 10 megapixel limit. Resize it to 10,000,000 pixels or fewer and try again.`,
    };
  }

  return {
    ok: true,
    format,
    width: dimensions.width,
    height: dimensions.height,
    bytes: file.size,
    sanitizedName: sanitizeBaseFilename(file.name),
  };
}
