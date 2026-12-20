import { requireVerifiedUser } from '../_shared/auth.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { verifyHmacSha256Hex } from '../_shared/crypto.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { getRazorpayCredentials } from '../_shared/razorpay.ts';
import { isNonEmptyString } from '../_shared/schemas.ts';

/**
 * Verifies the Razorpay Standard Checkout client callback signature on the server.
 * IMPORTANT: Does NOT grant credits or activate paid status.
 * Credits and subscription states are applied ONLY after a verified Razorpay webhook event.
 */
Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user } = await requireVerifiedUser(req);
    const creds = getRazorpayCredentials();

    const body = await req.json().catch(() => null);
    if (!body || (body.kind !== 'credit_pack' && body.kind !== 'subscription')) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const paymentId = body.razorpay_payment_id;
    const signature = body.razorpay_signature;
    if (!isNonEmptyString(paymentId, 128) || !isNonEmptyString(signature, 256)) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    let message = '';
    if (body.kind === 'credit_pack') {
      if (!isNonEmptyString(body.razorpay_order_id, 128)) {
        return errorResponse(req, 'INVALID_REQUEST');
      }
      message = `${body.razorpay_order_id}|${paymentId}`;
    } else {
      if (!isNonEmptyString(body.razorpay_subscription_id, 128)) {
        return errorResponse(req, 'INVALID_REQUEST');
      }
      message = `${paymentId}|${body.razorpay_subscription_id}`;
    }

    const valid = await verifyHmacSha256Hex(creds.keySecret, message, signature);
    if (!valid) {
      logSafe('warn', 'checkout_signature_mismatch', { user_id: user.id, kind: body.kind });
      return errorResponse(req, 'PAYMENT_VERIFICATION_FAILED');
    }

    logSafe('info', 'checkout_signature_verified_pending_webhook', {
      user_id: user.id,
      kind: body.kind,
    });

    return jsonResponse(req, {
      verified: true,
      status: 'pending_webhook',
      message: 'Payment signature verified. Waiting for Razorpay webhook confirmation before updating your balance.',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, code);
  }
});
