import { requireVerifiedUser } from '../_shared/auth.ts';
import { destroyPrivateAsset, getCloudinaryConfig } from '../_shared/cloudinary.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { getRazorpayCredentials, razorpayFetch } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user, admin } = await requireVerifiedUser(req);
    const body = await req.json().catch(() => null);
    if (!body || body.confirmation !== 'DELETE MY ACCOUNT') {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    // 1. Best-effort cancellation of any active Razorpay subscription.
    const { data: sub } = await admin
      .from('subscriptions')
      .select('razorpay_subscription_id, status')
      .eq('owner_id', user.id)
      .maybeSingle();

    if (sub?.razorpay_subscription_id && ['active', 'authenticated', 'pending', 'paused'].includes(sub.status)) {
      try {
        const creds = getRazorpayCredentials();
        await razorpayFetch(
          creds,
          `/subscriptions/${encodeURIComponent(sub.razorpay_subscription_id)}/cancel`,
          { method: 'POST', body: { cancel_at_cycle_end: 0 } },
        );
      } catch {
        logSafe('warn', 'account_delete_subscription_cancel_failed', { user_id: user.id });
      }
    }

    // 2. Delete all remaining private Cloudinary assets owned by this user.
    const { data: jobs } = await admin
      .from('jobs')
      .select('source_public_id, result_public_id')
      .eq('owner_id', user.id);

    if (jobs && jobs.length > 0) {
      try {
        const cloudinary = getCloudinaryConfig();
        for (const job of jobs) {
          if (job.source_public_id) await destroyPrivateAsset(cloudinary, job.source_public_id);
          if (job.result_public_id) await destroyPrivateAsset(cloudinary, job.result_public_id);
        }
      } catch {
        logSafe('warn', 'account_delete_asset_cleanup_partial', { user_id: user.id });
      }
    }

    // 3. Delete Auth user (cascades profiles, jobs, usage_ledger, subscriptions).
    const { error: delUserErr } = await admin.auth.admin.deleteUser(user.id);
    if (delUserErr) {
      logSafe('error', 'account_delete_failed', { user_id: user.id });
      return errorResponse(req, 'INTERNAL_ERROR');
    }

    logSafe('info', 'account_deleted', { user_id: user.id });
    return jsonResponse(req, { ok: true, deleted: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, code);
  }
});
