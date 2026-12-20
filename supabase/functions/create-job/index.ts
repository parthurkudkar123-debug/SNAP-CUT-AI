import { requireVerifiedUser } from '../_shared/auth.ts';
import { buildSourcePublicId, createSignedUploadConfig, getCloudinaryConfig } from '../_shared/cloudinary.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { MAX_FILE_BYTES } from '../_shared/image-validation.ts';
import { isAllowedFormat, isNonEmptyString, sanitizeFilename } from '../_shared/schemas.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  try {
    const { user, admin } = await requireVerifiedUser(req);
    const cloudinary = getCloudinaryConfig();

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const idempotencyKey =
      req.headers.get('x-idempotency-key') ||
      (isNonEmptyString(body.idempotency_key, 128) ? body.idempotency_key.trim() : '');
    if (!isNonEmptyString(idempotencyKey, 128)) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const fileFormat = body.format;
    const fileBytes = Number(body.bytes);
    if (!isAllowedFormat(fileFormat)) {
      return errorResponse(req, 'INVALID_IMAGE_FORMAT');
    }
    if (!Number.isFinite(fileBytes) || fileBytes <= 0 || fileBytes > MAX_FILE_BYTES) {
      return errorResponse(req, fileBytes > MAX_FILE_BYTES ? 'FILE_TOO_LARGE' : 'INVALID_REQUEST');
    }

    const originalFilename = sanitizeFilename(body.filename);

    const { data: rpcResult, error: rpcError } = await admin.rpc('reserve_job_credit', {
      p_owner_id: user.id,
      p_idempotency_key: idempotencyKey,
      p_original_filename: originalFilename,
      p_input_format: fileFormat,
      p_input_bytes: Math.round(fileBytes),
    });

    if (rpcError || !rpcResult) {
      logSafe('error', 'reserve_job_credit_failed', { user_id: user.id });
      return errorResponse(req, 'INTERNAL_ERROR');
    }

    if (!rpcResult.ok) {
      return errorResponse(req, rpcResult.error_code || 'QUOTA_EXHAUSTED', {
        quota: rpcResult.quota,
      });
    }

    const jobId = rpcResult.job_id as string;
    const jobStatus = rpcResult.status as string;
    const sourcePublicId = buildSourcePublicId(cloudinary, user.id, jobId);

    // Only assign source_public_id when the job is newly created / awaiting upload.
    if (!rpcResult.idempotent || jobStatus === 'uploading') {
      const { error: updateErr } = await admin
        .from('jobs')
        .update({ source_public_id: sourcePublicId })
        .eq('id', jobId)
        .eq('owner_id', user.id)
        .eq('status', 'uploading');

      if (updateErr) {
        logSafe('error', 'job_source_id_update_failed', { job_id: jobId, user_id: user.id });
        return errorResponse(req, 'INTERNAL_ERROR');
      }
    }

    const upload = await createSignedUploadConfig(cloudinary, sourcePublicId, MAX_FILE_BYTES);

    logSafe('info', 'job_created', {
      job_id: jobId,
      user_id: user.id,
      credit_source: rpcResult.credit_source,
      idempotent: Boolean(rpcResult.idempotent),
    });

    return jsonResponse(req, {
      job_id: jobId,
      status: rpcResult.status,
      credit_source: rpcResult.credit_source,
      upload,
      quota: rpcResult.quota,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    logSafe('warn', 'create_job_error', { code });
    return errorResponse(req, code);
  }
});
