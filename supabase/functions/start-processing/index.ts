import { requireVerifiedUser } from '../_shared/auth.ts';
import {
  buildResultPublicId,
  buildSourcePublicId,
  createSignedPrivateDownloadUrl,
  createSignedUploadConfig,
  destroyPrivateAsset,
  fetchPrivateAssetBytes,
  getCloudinaryConfig,
} from '../_shared/cloudinary.ts';
import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { errorResponse, logSafe } from '../_shared/errors.ts';
import { validateImageBytes } from '../_shared/image-validation.ts';
import { isNonEmptyString, isUuid } from '../_shared/schemas.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'METHOD_NOT_ALLOWED');

  let jobIdForRollback: string | null = null;
  let sourcePublicIdForCleanup: string | null = null;
  let adminForRollback: Awaited<ReturnType<typeof requireVerifiedUser>>['admin'] | null = null;

  try {
    const { user, admin } = await requireVerifiedUser(req);
    adminForRollback = admin;
    const cloudinary = getCloudinaryConfig();

    const n8nWebhookUrl = Deno.env.get('N8N_PROCESS_WEBHOOK_URL')?.trim();
    const n8nSecret = Deno.env.get('N8N_WEBHOOK_SECRET')?.trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
    if (!n8nWebhookUrl || !n8nSecret || !supabaseUrl) {
      throw new Error('SERVICE_UNAVAILABLE');
    }

    const body = await req.json().catch(() => null);
    if (!body || !isUuid(body.job_id) || !isNonEmptyString(body.asset_id, 300)) {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const jobId = body.job_id;
    const submittedPublicId = body.asset_id.trim();

    const { data: job, error: jobErr } = await admin
      .from('jobs')
      .select('id, owner_id, status, source_public_id')
      .eq('id', jobId)
      .eq('owner_id', user.id)
      .single();

    if (jobErr || !job) {
      return errorResponse(req, 'JOB_NOT_FOUND');
    }

    if (job.status === 'processing' || job.status === 'completed') {
      return jsonResponse(req, { job_id: job.id, status: job.status });
    }
    if (job.status === 'failed' || job.status === 'expired') {
      return errorResponse(req, 'INVALID_REQUEST');
    }

    const expectedSourceId = buildSourcePublicId(cloudinary, user.id, job.id);
    if (submittedPublicId !== expectedSourceId || job.source_public_id !== expectedSourceId) {
      return errorResponse(req, 'ASSET_OWNERSHIP_INVALID');
    }

    jobIdForRollback = job.id;
    sourcePublicIdForCleanup = expectedSourceId;

    await admin
      .from('jobs')
      .update({ status: 'validating' })
      .eq('id', job.id)
      .eq('owner_id', user.id);

    // Server-side validation of actual uploaded bytes (magic bytes, format, animation, size, megapixels)
    const rawBytes = await fetchPrivateAssetBytes(cloudinary, expectedSourceId);
    const info = validateImageBytes(rawBytes);

    await admin
      .from('jobs')
      .update({
        status: 'processing',
        input_format: info.format,
        input_bytes: info.bytes,
        input_width: info.width,
        input_height: info.height,
      })
      .eq('id', job.id)
      .eq('owner_id', user.id);

    // Short-lived private signed source URL (only passed server-to-server to n8n)
    const signedSourceUrl = await createSignedPrivateDownloadUrl(cloudinary, expectedSourceId, {
      ttlSeconds: 300,
    });

    // Pre-sign a single destination upload config so n8n uploads directly to the private result path
    const resultPublicId = buildResultPublicId(cloudinary, user.id, job.id);
    const resultUpload = await createSignedUploadConfig(cloudinary, resultPublicId, 20 * 1024 * 1024);

    const callbackUrl = `${supabaseUrl}/functions/v1/n8n-callback`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let n8nRes: Response;
    try {
      n8nRes = await fetch(n8nWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SnapCut-Webhook-Secret': n8nSecret,
        },
        body: JSON.stringify({
          job_id: job.id,
          source_url: signedSourceUrl,
          source_public_id: expectedSourceId,
          result_public_id: resultPublicId,
          result_upload: resultUpload,
          callback_url: callbackUrl,
          input_width: info.width,
          input_height: info.height,
          input_format: info.format,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!n8nRes.ok) {
      throw new Error('PROCESSING_START_FAILED');
    }

    logSafe('info', 'processing_triggered', {
      job_id: job.id,
      user_id: user.id,
      format: info.format,
      width: info.width,
      height: info.height,
    });

    return jsonResponse(req, { job_id: job.id, status: 'processing' }, 202);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    logSafe('warn', 'start_processing_error', { job_id: jobIdForRollback, code });

    // Clean up source asset and release reserved credit on validation/start failure
    if (jobIdForRollback && adminForRollback) {
      try {
        await adminForRollback.rpc('finalize_job_failure', {
          p_job_id: jobIdForRollback,
          p_safe_error_code: code,
          p_provider_request_id: null,
        });

        if (sourcePublicIdForCleanup) {
          const cloudinary = getCloudinaryConfig();
          const del = await destroyPrivateAsset(cloudinary, sourcePublicIdForCleanup);
          if (del.deleted || del.notFound) {
            await adminForRollback
              .from('jobs')
              .update({ source_public_id: null, source_deleted_at: new Date().toISOString() })
              .eq('id', jobIdForRollback);
          }
        }
      } catch {
        // Hourly cleanup workflow handles any orphaned asset retries.
      }
    }

    return errorResponse(req, code);
  }
});
