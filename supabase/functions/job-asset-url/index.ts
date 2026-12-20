import { requireVerifiedUser } from '../_shared/auth.ts';
import { createSignedPrivateDownloadUrl, getCloudinaryConfig } from '../_shared/cloudinary.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { isUuid, sanitizeFilename } from '../_shared/schemas.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user, admin } = await requireVerifiedUser(req);
    const cloudinary = getCloudinaryConfig();

    const body = await req.json().catch(() => null);
    if (!body || !isUuid(body.job_id)) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const mode = body.mode === 'download' ? 'download' : 'preview';
    // Never allow JPEG for transparent results.
    const requestedFormat = body.format === 'webp' ? 'webp' : 'png';

    const { data: job, error } = await admin
      .from('jobs')
      .select('id, owner_id, status, original_filename, result_public_id, result_expires_at, result_deleted_at, output_has_alpha')
      .eq('id', body.job_id)
      .eq('owner_id', user.id)
      .single();

    if (error || !job) {
      return errorResponse(req, 'JOB_NOT_FOUND');
    }

    if (job.status !== 'completed') {
      return errorResponse(req, job.status === 'expired' ? 'RESULT_EXPIRED' : 'RESULT_NOT_READY');
    }

    const expired =
      !job.result_public_id ||
      Boolean(job.result_deleted_at) ||
      (job.result_expires_at && new Date(job.result_expires_at).getTime() <= Date.now());

    if (expired) {
      return errorResponse(req, 'RESULT_EXPIRED');
    }

    // Only offer WebP when transparency is preserved.
    const finalFormat = requestedFormat === 'webp' && job.output_has_alpha !== false ? 'webp' : 'png';
    const baseName = sanitizeFilename(job.original_filename);
    const downloadName = `${baseName}-snapcut.${finalFormat}`;

    // Short-lived signed URL (5 minutes)
    const signedUrl = await createSignedPrivateDownloadUrl(cloudinary, job.result_public_id, {
      format: finalFormat,
      ttlSeconds: 300,
      attachment: mode === 'download',
      filename: mode === 'download' ? downloadName : undefined,
    });

    logSafe('info', 'asset_url_issued', {
      job_id: job.id,
      user_id: user.id,
      mode,
      format: finalFormat,
    });

    return jsonResponse(req, {
      url: signedUrl,
      format: finalFormat,
      filename: downloadName,
      expires_in_seconds: 300,
      result_expires_at: job.result_expires_at,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, code);
  }
});
