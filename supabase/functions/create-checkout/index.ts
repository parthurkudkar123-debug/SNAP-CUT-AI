import { requireVerifiedUser } from '../_shared/auth.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { getRazorpayCatalogConfig, getRazorpayCredentials, razorpayFetch } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user, admin } = await requireVerifiedUser(req);
    const creds = getRazorpayCredentials();
    const catalog = getRazorpayCatalogConfig();

    const body = await req.json().catch(() => null);
    if (!body || (body.kind !== 'credit_pack' && body.kind !== 'subscription')) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    // Never accept price, amount, currency, or plan_id from the client.
    if (body.kind === 'credit_pack') {
      if (!catalog.creditPackAmount || !catalog.creditPackCurrency) {
        return errorResponse(req, 'PLAN_NOT_CONFIGURED');
      }

      const receipt = `sc_${user.id.slice(0, 8)}_${Date.now()}`.slice(0, 40);
      const order = await razorpayFetch(creds, '/orders', {
        method: 'POST',
        body: {
          amount: catalog.creditPackAmount,
          currency: catalog.creditPackCurrency,
          receipt,
          notes: {
            snapcut_user_id: user.id,
            snapcut_kind: 'credit_pack',
            snapcut_credits: '20',
          },
        },
      });

      logSafe('info', 'razorpay_order_created', { user_id: user.id, mode: creds.mode });

      return jsonResponse(req, {
        kind: 'credit_pack',
        key_id: creds.keyId,
        mode: creds.mode,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        name: 'SnapCut AI',
        description: `${catalog.creditPackName} (20 credits)`,
      });
    }

    // Recurring monthly subscription
    if (!catalog.monthlyPlanId) {
      return errorResponse(req, 'PLAN_NOT_CONFIGURED');
    }

    const { data: existingSub } = await admin
      .from('subscriptions')
      .select('status, razorpay_subscription_id')
      .eq('owner_id', user.id)
      .maybeSingle();

    // Only block retry when a subscription is actively running or authorized.
    // Abandoned 'created' checkouts may be replaced with a fresh subscription.
    if (existingSub && ['active', 'authenticated', 'pending'].includes(existingSub.status)) {
      return errorResponse(req, 'SUBSCRIPTION_EXISTS');
    }

    const subscription = await razorpayFetch(creds, '/subscriptions', {
      method: 'POST',
      body: {
        plan_id: catalog.monthlyPlanId,
        total_count: 120,
        quantity: 1,
        customer_notify: 1,
        notes: {
          snapcut_user_id: user.id,
          snapcut_kind: 'monthly_subscription',
        },
      },
    });

    const { error: upsertErr } = await admin.from('subscriptions').upsert(
      {
        owner_id: user.id,
        razorpay_subscription_id: subscription.id,
        razorpay_plan_id: catalog.monthlyPlanId,
        status: 'created',
        active_cycle_ref: null,
        current_start: null,
        current_end: null,
        cancel_at_period_end: false,
      },
      { onConflict: 'owner_id' },
    );

    if (upsertErr) {
      logSafe('error', 'subscription_upsert_failed', { user_id: user.id });
      return errorResponse(req, 'INTERNAL_ERROR');
    }

    logSafe('info', 'razorpay_subscription_created', { user_id: user.id, mode: creds.mode });

    return jsonResponse(req, {
      kind: 'subscription',
      key_id: creds.keyId,
      mode: creds.mode,
      subscription_id: subscription.id,
      name: 'SnapCut AI',
      description: `${catalog.monthlyPlanName} (100 credits per billing cycle)`,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    logSafe('warn', 'create_checkout_error', { code });
    return errorResponse(req, code === 'RAZORPAY_API_ERROR' ? 'SERVICE_UNAVAILABLE' : code);
  }
});
