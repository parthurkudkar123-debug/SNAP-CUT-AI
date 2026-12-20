const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isNonEmptyString(value: unknown, maxLen = 256): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLen;
}

export function isAllowedFormat(value: unknown): value is 'png' | 'jpeg' | 'webp' {
  return value === 'png' || value === 'jpeg' || value === 'webp';
}

export function sanitizeFilename(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) return 'image';
  const base = name
    .replace(/[/\\]/g, '')
    .replace(/[^\w.\- ()]/g, '_')
    .replace(/\.+/g, '.')
    .trim();
  const withoutExt = base.replace(/\.(png|jpe?g|webp)$/i, '');
  const cleaned = (withoutExt || 'image').slice(0, 80).replace(/^[\s._-]+|[\s._-]+$/g, '');
  return cleaned || 'image';
}

export function isSafeErrorCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z0-9_]{2,64}$/.test(value);
}
