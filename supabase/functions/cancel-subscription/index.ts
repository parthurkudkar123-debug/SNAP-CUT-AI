import { requireVerifiedUser } from '../_shared/auth.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { getRazorpayCredentials, razorpayFetch } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user, admin } = await requireVerifiedUser(req);
    const creds = getRazorpayCredentials();

    const { data: sub, error } = await admin
      .from('subscriptions')
      .select('razorpay_subscription_id, status')
      .eq('owner_id', user.id)
      .maybeSingle();

    if (error || !sub?.razorpay_subscription_id) {
      return errorResponse(req, 'SUBSCRIPTION_NOT_FOUND');
    }

    if (!['active', 'authenticated', 'pending', 'paused'].includes(sub.status)) {
      return errorResponse(req, 'SUBSCRIPTION_NOT_FOUND');
    }

    await razorpayFetch(
      creds,
      `/subscriptions/${encodeURIComponent(sub.razorpay_subscription_id)}/cancel`,
      {
        method: 'POST',
        body: { cancel_at_cycle_end: 1 },
      },
    );

    await admin
      .from('subscriptions')
      .update({ cancel_at_period_end: true })
      .eq('owner_id', user.id);

    logSafe('info', 'subscription_cancel_requested', { user_id: user.id });

    return jsonResponse(req, {
      ok: true,
      cancel_at_period_end: true,
      message: 'Your subscription is set to cancel at the end of the current billing cycle.',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, code === 'RAZORPAY_API_ERROR' ? 'SERVICE_UNAVAILABLE' : code);
  }
});
