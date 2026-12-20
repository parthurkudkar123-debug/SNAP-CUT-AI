import { getAdminClient } from '../_shared/auth.ts';
import { webhookJsonResponse } from '../_shared/cors.ts';
import { verifyHmacSha256Hex } from '../_shared/crypto.ts';
import { logSafe } from '../_shared/errors.ts';
import { getRazorpayCatalogConfig } from '../_shared/razorpay.ts';
import { isUuid } from '../_shared/schemas.ts';

function toIsoFromUnix(seconds: unknown): string | null {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString();
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return webhookJsonResponse({ error_code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim();
  if (!webhookSecret) {
    return webhookJsonResponse({ error_code: 'SERVICE_UNAVAILABLE' }, 503);
  }

  // Read original raw body BEFORE parsing JSON for HMAC verification.
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') || '';
  const eventIdHeader = req.headers.get('x-razorpay-event-id')?.trim() || '';

  const valid = await verifyHmacSha256Hex(webhookSecret, rawBody, signature);
  if (!valid) {
    logSafe('warn', 'razorpay_webhook_invalid_signature');
    return webhookJsonResponse({ error_code: 'INVALID_SIGNATURE' }, 401);
  }

  let event: Record<string, any>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return webhookJsonResponse({ error_code: 'INVALID_REQUEST' }, 400);
  }

  const eventType = typeof event.event === 'string' ? event.event : 'unknown';
  const eventId = eventIdHeader || (typeof event.id === 'string' ? event.id : '');
  if (!eventId) {
    return webhookJsonResponse({ error_code: 'INVALID_REQUEST' }, 400);
  }

  const admin = getAdminClient();
  const catalog = getRazorpayCatalogConfig();

  // Deduplicate using razorpay_events.event_id
  const { data: existingEvent } = await admin
    .from('razorpay_events')
    .select('status')
    .eq('event_id', eventId)
    .maybeSingle();

  if (existingEvent && (existingEvent.status === 'processed' || existingEvent.status === 'ignored')) {
    return webhookJsonResponse({ ok: true, duplicate: true });
  }

  if (!existingEvent) {
    const { error: insertErr } = await admin.from('razorpay_events').insert({
      event_id: eventId,
      event_type: eventType,
      status: 'processing',
    });
    if (insertErr) {
      // Concurrent duplicate delivery
      return webhookJsonResponse({ ok: true, duplicate: true });
    }
  }

  try {
    let outcome: 'processed' | 'ignored' = 'ignored';
    let safeErrorCode: string | null = null;

    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;
    const subEntity = event.payload?.subscription?.entity;

    if (eventType === 'payment.failed') {
      // Explicitly record failed payment events without granting credits.
      logSafe('info', 'razorpay_payment_failed', {
        event_id: eventId,
        kind: paymentEntity?.notes?.snapcut_kind || null,
      });
      outcome = 'processed';
      safeErrorCode = 'PAYMENT_FAILED';
    } else if (eventType === 'order.paid' || eventType === 'payment.captured') {
      const notes = orderEntity?.notes || paymentEntity?.notes || {};
      const userId = notes.snapcut_user_id;
      const kind = notes.snapcut_kind;

      // Credit pack grant ONLY when trusted amount & currency match server config.
      if (kind === 'credit_pack' && isUuid(userId) && catalog.creditPackAmount && catalog.creditPackCurrency) {
        const paidAmount = Number(orderEntity?.amount_paid ?? paymentEntity?.amount ?? 0);
        const paidCurrency = String(orderEntity?.currency ?? paymentEntity?.currency ?? '').toUpperCase();
        const grantKey = orderEntity?.id ? `order:${orderEntity.id}` : `event:${eventId}`;

        if (paidAmount === catalog.creditPackAmount && paidCurrency === catalog.creditPackCurrency) {
          const { error: grantErr } = await admin.rpc('grant_credit_pack', {
            p_owner_id: userId,
            p_event_id: grantKey,
            p_quantity: 20,
          });
          if (grantErr) throw grantErr;
          outcome = 'processed';
        } else {
          logSafe('warn', 'razorpay_amount_mismatch', { event_type: eventType });
          outcome = 'ignored';
        }
      }
    } else if (
      eventType === 'subscription.charged' ||
      eventType === 'subscription.activated'
    ) {
      const subId = subEntity?.id;
      const notesUserId = subEntity?.notes?.snapcut_user_id;
      let ownerId: string | null = isUuid(notesUserId) ? notesUserId : null;

      if (!ownerId && subId) {
        const { data: row } = await admin
          .from('subscriptions')
          .select('owner_id')
          .eq('razorpay_subscription_id', subId)
          .maybeSingle();
        ownerId = row?.owner_id || null;
      }

      if (ownerId && subId) {
        const currentStart = toIsoFromUnix(subEntity.current_start) || new Date().toISOString();
        const currentEnd = toIsoFromUnix(subEntity.current_end);
        const cycleRef = `${subId}:${subEntity.current_start || eventId}`;

        const eventPlanId = subEntity.plan_id || catalog.monthlyPlanId;
        if (eventType === 'subscription.charged') {
          if (catalog.monthlyPlanId && subEntity.plan_id && subEntity.plan_id !== catalog.monthlyPlanId) {
            logSafe('warn', 'razorpay_plan_mismatch', { event_id: eventId });
            outcome = 'ignored';
            safeErrorCode = 'PLAN_MISMATCH';
          } else {
            const { error: refreshErr } = await admin.rpc('refresh_subscription_cycle', {
              p_owner_id: ownerId,
              p_event_id: eventId,
              p_subscription_id: subId,
              p_plan_id: eventPlanId,
              p_status: 'active',
              p_cycle_ref: cycleRef,
              p_current_start: currentStart,
              p_current_end: currentEnd,
              p_credits: 100,
            });
            if (refreshErr) throw refreshErr;
            outcome = 'processed';
          }
        } else {
          await admin.from('subscriptions').upsert(
            {
              owner_id: ownerId,
              razorpay_subscription_id: subId,
              razorpay_plan_id: eventPlanId,
              status: 'active',
              current_start: currentStart,
              current_end: currentEnd,
              cancel_at_period_end: false,
            },
            { onConflict: 'owner_id' },
          );
          outcome = 'processed';
        }
      }
    } else if (
      eventType === 'subscription.authenticated' ||
      eventType === 'subscription.pending' ||
      eventType === 'subscription.halted' ||
      eventType === 'subscription.cancelled' ||
      eventType === 'subscription.completed' ||
      eventType === 'subscription.paused' ||
      eventType === 'subscription.resumed'
    ) {
      const subId = subEntity?.id;
      if (subId) {
        const mappedStatus = eventType === 'subscription.resumed'
          ? 'active'
          : eventType.replace('subscription.', '');

        const { error: updateErr } = await admin
          .from('subscriptions')
          .update({
            status: mappedStatus,
            current_start: toIsoFromUnix(subEntity.current_start),
            current_end: toIsoFromUnix(subEntity.current_end),
            cancel_at_period_end: mappedStatus === 'cancelled',
          })
          .eq('razorpay_subscription_id', subId);

        if (updateErr) throw updateErr;
        outcome = 'processed';
      }
    }

    await admin
      .from('razorpay_events')
      .update({
        status: outcome,
        processed_at: new Date().toISOString(),
        safe_error_code: safeErrorCode,
      })
      .eq('event_id', eventId);

    logSafe('info', 'razorpay_webhook_handled', { event_type: eventType, outcome });
    return webhookJsonResponse({ ok: true, status: outcome });
  } catch (err) {
    await admin
      .from('razorpay_events')
      .update({
        status: 'failed',
        safe_error_code: 'WEBHOOK_PROCESSING_FAILED',
      })
      .eq('event_id', eventId);

    logSafe('error', 'razorpay_webhook_error', {
      event_type: eventType,
      code: err instanceof Error ? err.message : 'INTERNAL_ERROR',
    });
    return webhookJsonResponse({ error_code: 'INTERNAL_ERROR' }, 500);
  }
});
