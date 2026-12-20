import { getAdminClient } from '../_shared/auth.ts';
import { destroyPrivateAsset, getCloudinaryConfig } from '../_shared/cloudinary.ts';
import { webhookJsonResponse } from '../_shared/cors.ts';
import { timingSafeEqual } from '../_shared/crypto.ts';
import { logSafe } from '../_shared/errors.ts';

/**
 * Secret-protected cleanup endpoint invoked hourly by the n8n Cloud cleanup-expired workflow.
 * Deletes expired result assets (> 24h), orphaned source assets (> 1h), and fails stale jobs (> 30m).
 */
Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return webhookJsonResponse({ error_code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const expectedSecret = Deno.env.get('CLEANUP_SECRET')?.trim();
  if (!expectedSecret) {
    return webhookJsonResponse({ error_code: 'SERVICE_UNAVAILABLE' }, 503);
  }

  const providedSecret = req.headers.get('x-snapcut-cleanup-secret') || '';
  if (!timingSafeEqual(expectedSecret, providedSecret)) {
    logSafe('warn', 'cleanup_invalid_secret');
    return webhookJsonResponse({ error_code: 'INVALID_SIGNATURE' }, 401);
  }

  try {
    const admin = getAdminClient();
    const cloudinary = getCloudinaryConfig();
    const nowIso = new Date().toISOString();
    const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const thirtyMinAgoIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    let expiredResultsDeleted = 0;
    let orphanedSourcesDeleted = 0;
    let staleJobsFailed = 0;

    // 1. Delete expired result assets (result_expires_at <= now)
    const { data: expiredJobs } = await admin
      .from('jobs')
      .select('id, result_public_id')
      .not('result_public_id', 'is', null)
      .is('result_deleted_at', null)
      .lte('result_expires_at', nowIso)
      .limit(100);

    for (const job of expiredJobs || []) {
      const del = await destroyPrivateAsset(cloudinary, job.result_public_id);
      if (del.deleted || del.notFound) {
        await admin
          .from('jobs')
          .update({
            status: 'expired',
            result_public_id: null,
            result_deleted_at: nowIso,
          })
          .eq('id', job.id);
        expiredResultsDeleted++;
      }
    }

    // 2. Delete orphaned source assets older than 1 hour
    const { data: orphanedSources } = await admin
      .from('jobs')
      .select('id, source_public_id')
      .not('source_public_id', 'is', null)
      .is('source_deleted_at', null)
      .lte('created_at', oneHourAgoIso)
      .limit(100);

    for (const job of orphanedSources || []) {
      const del = await destroyPrivateAsset(cloudinary, job.source_public_id);
      if (del.deleted || del.notFound) {
        await admin
          .from('jobs')
          .update({
            source_public_id: null,
            source_deleted_at: nowIso,
          })
          .eq('id', job.id);
        orphanedSourcesDeleted++;
      }
    }

    // 3. Release credits for jobs stuck in uploading/validating/processing for > 30 minutes
    const { data: staleJobs } = await admin
      .from('jobs')
      .select('id')
      .in('status', ['uploading', 'validating', 'processing'])
      .lte('created_at', thirtyMinAgoIso)
      .limit(100);

    for (const job of staleJobs || []) {
      const { data: res } = await admin.rpc('finalize_job_failure', {
        p_job_id: job.id,
        p_safe_error_code: 'PROVIDER_TIMEOUT',
        p_provider_request_id: null,
      });
      if (res?.ok && !res?.idempotent) {
        staleJobsFailed++;
      }
    }

    logSafe('info', 'cleanup_completed', {
      expired_results_deleted: expiredResultsDeleted,
      orphaned_sources_deleted: orphanedSourcesDeleted,
      stale_jobs_failed: staleJobsFailed,
    });

    return webhookJsonResponse({
      ok: true,
      expired_results_deleted: expiredResultsDeleted,
      orphaned_sources_deleted: orphanedSourcesDeleted,
      stale_jobs_failed: staleJobsFailed,
      ran_at: nowIso,
    });
  } catch (err) {
    logSafe('error', 'cleanup_error', {
      code: err instanceof Error ? err.message : 'INTERNAL_ERROR',
    });
    return webhookJsonResponse({ error_code: 'INTERNAL_ERROR' }, 500);
  }
});
