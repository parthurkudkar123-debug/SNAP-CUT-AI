import { getAdminClient } from '../_shared/auth.ts';
import { destroyPrivateAsset, getCloudinaryConfig } from '../_shared/cloudinary.ts';
import { webhookJsonResponse } from '../_shared/cors.ts';
import { verifyHmacSha256Hex } from '../_shared/crypto.ts';
import { logSafe } from '../_shared/errors.ts';
import { isNonEmptyString, isSafeErrorCode, isUuid } from '../_shared/schemas.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return webhookJsonResponse({ error_code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  try {
    const secret = Deno.env.get('N8N_CALLBACK_SIGNING_SECRET')?.trim();
    if (!secret) {
      return webhookJsonResponse({ error_code: 'SERVICE_UNAVAILABLE' }, 503);
    }

    const providedSig = req.headers.get('x-snapcut-signature') || '';
    const rawBody = await req.text();

    // Verify HMAC-SHA256 signature against exact raw body before parsing JSON.
    const validSig = await verifyHmacSha256Hex(secret, rawBody, providedSig);
    if (!validSig) {
      logSafe('warn', 'n8n_callback_invalid_signature');
      return webhookJsonResponse({ error_code: 'INVALID_SIGNATURE' }, 401);
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return webhookJsonResponse({ error_code: 'INVALID_REQUEST' }, 400);
    }

    if (!isUuid(payload.job_id) || (payload.status !== 'completed' && payload.status !== 'failed')) {
      return webhookJsonResponse({ error_code: 'INVALID_REQUEST' }, 400);
    }

    const jobId = payload.job_id;
    const providerRequestId = isNonEmptyString(payload.provider_request_id, 128)
      ? payload.provider_request_id.trim()
      : null;

    const admin = getAdminClient();
    const cloudinary = getCloudinaryConfig();

    let sourcePublicId: string | null = null;

    if (payload.status === 'completed') {
      if (!isNonEmptyString(payload.result_public_id, 300)) {
        return webhookJsonResponse({ error_code: 'INVALID_REQUEST' }, 400);
      }

      const outW = Number(payload.output_width);
      const outH = Number(payload.output_height);
      const outputWidth = Number.isInteger(outW) && outW > 0 ? outW : null;
      const outputHeight = Number.isInteger(outH) && outH > 0 ? outH : null;
      const outputFormat = payload.output_format === 'webp' ? 'webp' : 'png';
      const outputHasAlpha = typeof payload.output_has_alpha === 'boolean' ? payload.output_has_alpha : true;

      // Verify result_public_id matches this job's expected private folder before saving
      const { data: jobRow } = await admin
        .from('jobs')
        .select('owner_id, source_public_id')
        .eq('id', jobId)
        .single();

      if (!jobRow) {
        return webhookJsonResponse({ error_code: 'JOB_NOT_FOUND' }, 404);
      }

      const expectedPrefix = `${cloudinary.privateFolder}/${jobRow.owner_id}/${jobId}/`;
      if (!String(payload.result_public_id).startsWith(expectedPrefix)) {
        return webhookJsonResponse({ error_code: 'ASSET_OWNERSHIP_INVALID' }, 403);
      }

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const { data: rpcRes, error: rpcErr } = await admin.rpc('finalize_job_success', {
        p_job_id: jobId,
        p_result_public_id: String(payload.result_public_id).trim(),
        p_output_width: outputWidth,
        p_output_height: outputHeight,
        p_output_format: outputFormat,
        p_output_has_alpha: outputHasAlpha,
        p_provider_request_id: providerRequestId,
        p_result_expires_at: expiresAt,
      });

      if (rpcErr || !rpcRes?.ok) {
        logSafe('warn', 'finalize_job_success_failed', { job_id: jobId });
        return webhookJsonResponse({ error_code: rpcRes?.error_code || 'INTERNAL_ERROR' }, 409);
      }

      sourcePublicId = rpcRes.source_public_id || jobRow.source_public_id || null;
      logSafe('info', 'job_completed', { job_id: jobId, idempotent: Boolean(rpcRes.idempotent) });
    } else {
      const safeErrorCode = isSafeErrorCode(payload.safe_error_code)
        ? payload.safe_error_code
        : 'PROVIDER_ERROR';

      const { data: rpcRes, error: rpcErr } = await admin.rpc('finalize_job_failure', {
        p_job_id: jobId,
        p_safe_error_code: safeErrorCode,
        p_provider_request_id: providerRequestId,
      });

      if (rpcErr || !rpcRes?.ok) {
        logSafe('warn', 'finalize_job_failure_failed', { job_id: jobId });
        return webhookJsonResponse({ error_code: rpcRes?.error_code || 'INTERNAL_ERROR' }, 409);
      }

      sourcePublicId = rpcRes.source_public_id || null;
      logSafe('info', 'job_failed', {
        job_id: jobId,
        safe_error_code: safeErrorCode,
        idempotent: Boolean(rpcRes.idempotent),
      });
    }

    // Always delete the original Cloudinary source immediately after success or failure.
    if (sourcePublicId) {
      const del = await destroyPrivateAsset(cloudinary, sourcePublicId);
      if (del.deleted || del.notFound) {
        await admin
          .from('jobs')
          .update({ source_public_id: null, source_deleted_at: new Date().toISOString() })
          .eq('id', jobId);
      }
    }

    return webhookJsonResponse({ ok: true, job_id: jobId });
  } catch (err) {
    logSafe('error', 'n8n_callback_error', {
      code: err instanceof Error ? err.message : 'INTERNAL_ERROR',
    });
    return webhookJsonResponse({ error_code: 'INTERNAL_ERROR' }, 500);
  }
});
