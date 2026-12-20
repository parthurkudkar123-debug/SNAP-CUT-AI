export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDimensions(width, height) {
  if (!width || !height) return 'Unavailable';
  return `${width} × ${height} px`;
}

export function formatUtcDateTime(isoString) {
  if (!isoString) return 'Unavailable';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return `${date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })} UTC`;
}

export function formatCurrencyAmount(amountSmallestUnit, currency) {
  if (!Number.isFinite(amountSmallestUnit) || !currency) return null;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amountSmallestUnit / 100);
  } catch {
    return `${(amountSmallestUnit / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

export function getSafeErrorMessage(code) {
  const map = {
    QUOTA_EXHAUSTED: 'Your available limit is used up. Wait for the daily UTC reset or add credits.',
    INVALID_IMAGE_FORMAT: 'Only static PNG, JPEG, and WebP files are accepted.',
    ANIMATED_IMAGE_NOT_SUPPORTED: 'Animated images are not supported.',
    FILE_TOO_LARGE: 'File exceeded the 20 MB limit.',
    IMAGE_TOO_MANY_PIXELS: 'Image exceeded the 10 megapixel limit.',
    MALFORMED_IMAGE: 'The image file appeared corrupted or unreadable.',
    PROCESSING_START_FAILED: 'Could not start processing. Reserved credit was released.',
    PROVIDER_MODERATION_BLOCKED: 'Stopped by content safety checks. Reserved credit was released.',
    PROVIDER_TIMEOUT: 'Processing timed out. Reserved credit was released.',
    PROVIDER_RATE_LIMITED: 'Processing service was busy. Reserved credit was released.',
    PROVIDER_EMPTY_RESULT: 'Processing returned an empty result. Reserved credit was released.',
    PROVIDER_ERROR: 'Background removal failed. Reserved credit was released.',
    RESULT_EXPIRED: 'Result expired and was deleted after 24 hours.',
  };
  return map[code] || 'Background removal did not complete. Reserved credit was released.';
}

export function formatStatusLabel(status) {
  const labels = {
    uploading: 'Uploading image',
    validating: 'Checking image',
    processing: 'Removing background',
    completed: 'Completed',
    failed: 'Failed',
    expired: 'Expired',
    active: 'Active',
    authenticated: 'Authenticated',
    pending: 'Pending',
    halted: 'Payment issue',
    cancelled: 'Cancelled',
    paused: 'Paused',
    created: 'Awaiting payment',
  };
  return labels[status] || status || 'Unknown';
}

export function isJobResultExpired(job) {
  if (!job) return true;
  if (job.status === 'expired' || job.result_deleted_at) return true;
  if (!job.result_expires_at) return true;
  return new Date(job.result_expires_at).getTime() <= Date.now();
}
