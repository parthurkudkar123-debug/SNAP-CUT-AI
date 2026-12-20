import { jsonResponse } from './cors.ts';

export const SAFE_ERRORS: Record<string, { status: number; message: string }> = {
  UNAUTHORIZED: { status: 401, message: 'Sign in with a verified email account to continue.' },
  EMAIL_NOT_VERIFIED: { status: 403, message: 'Verify your email address before processing images.' },
  METHOD_NOT_ALLOWED: { status: 405, message: 'Request method is not supported.' },
  INVALID_REQUEST: { status: 400, message: 'The request payload is invalid.' },
  SERVICE_UNAVAILABLE: { status: 503, message: 'This service is temporarily unavailable because required configuration is missing or offline.' },
  QUOTA_EXHAUSTED: { status: 402, message: 'You have reached your available background removal limit. Try again after the daily UTC reset or add credits on the Pricing page.' },
  JOB_NOT_FOUND: { status: 404, message: 'The requested job could not be found.' },
  ASSET_OWNERSHIP_INVALID: { status: 403, message: 'The uploaded asset does not match this job.' },
  INVALID_IMAGE_FORMAT: { status: 400, message: 'Only static PNG, JPEG, and WebP images are supported. Upload a single PNG, JPEG, or WebP file.' },
  ANIMATED_IMAGE_NOT_SUPPORTED: { status: 400, message: 'Animated images are not supported. Upload a static PNG, JPEG, or WebP image.' },
  FILE_TOO_LARGE: { status: 400, message: 'The file exceeds the 20 MB limit. Compress or resize the image and try again.' },
  IMAGE_TOO_MANY_PIXELS: { status: 400, message: 'The image exceeds the 10 megapixel limit. Resize the image to 10,000,000 pixels or fewer and try again.' },
  MALFORMED_IMAGE: { status: 400, message: 'The image file appears corrupted or malformed. Export a fresh PNG, JPEG, or WebP file and try again.' },
  RESULT_EXPIRED: { status: 410, message: 'This result has expired and was deleted after the 24-hour retention period.' },
  RESULT_NOT_READY: { status: 409, message: 'The processed result is not ready yet.' },
  PROCESSING_START_FAILED: { status: 502, message: 'Could not start image processing. Your reserved credit has been released.' },
  PROVIDER_MODERATION_BLOCKED: { status: 422, message: 'The image could not be processed due to content safety checks. Your credit has been released.' },
  PROVIDER_TIMEOUT: { status: 504, message: 'Image processing timed out. Your credit has been released. Try again.' },
  PROVIDER_RATE_LIMITED: { status: 429, message: 'The processing service is busy. Your credit has been released. Try again shortly.' },
  PROVIDER_EMPTY_RESULT: { status: 502, message: 'The processing service returned an empty result. Your credit has been released.' },
  PROVIDER_ERROR: { status: 502, message: 'Background removal failed. Your credit has been released. Try again or use a different image.' },
  PLAN_NOT_CONFIGURED: { status: 503, message: 'This plan is not currently configured for checkout.' },
  SUBSCRIPTION_EXISTS: { status: 409, message: 'You already have an active or pending subscription.' },
  SUBSCRIPTION_NOT_FOUND: { status: 404, message: 'No active subscription was found for this account.' },
  INVALID_SIGNATURE: { status: 401, message: 'Request signature verification failed.' },
  PAYMENT_VERIFICATION_FAILED: { status: 400, message: 'Payment signature could not be verified. Credits are only added after a verified payment event.' },
  INTERNAL_ERROR: { status: 500, message: 'An unexpected error occurred. Try again later.' },
};

export function errorResponse(req: Request, code: string, extra?: Record<string, unknown>): Response {
  const def = SAFE_ERRORS[code] || SAFE_ERRORS.INTERNAL_ERROR;
  return jsonResponse(
    req,
    {
      error_code: SAFE_ERRORS[code] ? code : 'INTERNAL_ERROR',
      message: def.message,
      ...(extra || {}),
    },
    def.status,
  );
}

/**
 * Structured non-sensitive logger.
 * Never pass image bytes, signed URLs, API keys, payment details, or full provider responses.
 */
export function logSafe(level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, string | number | boolean | null | undefined>) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta || {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}
