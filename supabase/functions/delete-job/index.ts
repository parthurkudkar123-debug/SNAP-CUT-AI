import { requireVerifiedUser } from '../_shared/auth.ts';
import { destroyPrivateAsset, getCloudinaryConfig } from '../_shared/cloudinary.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { isUuid } from '../_shared/schemas.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user, admin } = await requireVerifiedUser(req);
    const body = await req.json().catch(() => null);
    if (!body || !isUuid(body.job_id)) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const { data: job, error } = await admin
      .from('jobs')
      .select('id, source_public_id, result_public_id')
      .eq('id', body.job_id)
      .eq('owner_id', user.id)
      .single();

    if (error || !job) {
      return errorResponse(req, 'JOB_NOT_FOUND');
    }

    // Attempt immediate deletion of any remaining Cloudinary assets.
    try {
      const cloudinary = getCloudinaryConfig();
      if (job.source_public_id) await destroyPrivateAsset(cloudinary, job.source_public_id);
      if (job.result_public_id) await destroyPrivateAsset(cloudinary, job.result_public_id);
    } catch {
      logSafe('warn', 'delete_job_asset_cleanup_skipped', { job_id: job.id });
    }

    // Note: usage_ledger.job_id uses ON DELETE SET NULL so accounting integrity is preserved.
    const { error: deleteErr } = await admin
      .from('jobs')
      .delete()
      .eq('id', job.id)
      .eq('owner_id', user.id);

    if (deleteErr) {
      return errorResponse(req, 'INTERNAL_ERROR');
    }

    logSafe('info', 'job_deleted', { job_id: job.id, user_id: user.id });
    return jsonResponse(req, { ok: true, job_id: job.id });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, code);
  }
});
