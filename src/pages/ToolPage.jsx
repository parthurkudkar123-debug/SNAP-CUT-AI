import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Scissors, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { callEdgeFunction, uploadToCloudinarySigned } from '../lib/api';
import { validateImageFileClient } from '../lib/imageValidation';
import { formatBytes, formatDimensions, getSafeErrorMessage } from '../lib/format';
import { Dropzone } from '../components/Dropzone';
import { QuotaPanel } from '../components/QuotaPanel';
import { ResultViewer } from '../components/ResultViewer';
import { StateNotice } from '../components/StateNotice';

const POLL_INTERVAL_MS = 2500;
const MAX_POLL_ATTEMPTS = 60; // ~2.5 minutes

export function ToolPage() {
  const [quota, setQuota] = useState(null);
  const [quotaLoading, setQuotaLoading] = useState(true);

  const [selectedFile, setSelectedFile] = useState(null);
  const [fileMeta, setFileMeta] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState(null);
  const [validationError, setValidationError] = useState(null);

  const [stage, setStage] = useState('idle'); // idle | uploading | validating | processing | preparing | completed | failed
  const [uploadProgress, setUploadProgress] = useState(null); // measured { loaded, total } only
  const [activeJob, setActiveJob] = useState(null);
  const [resultUrl, setResultUrl] = useState(null);
  const [processError, setProcessError] = useState(null);
  const [pollWarning, setPollWarning] = useState(null);
  const [downloadingFormat, setDownloadingFormat] = useState(null);
  const [downloadError, setDownloadError] = useState(null);

  const pollTimerRef = useRef(null);
  const pollCountRef = useRef(0);
  const pollErrorCountRef = useRef(0);
  const idempotencyKeyRef = useRef(null);

  const fetchQuota = useCallback(async () => {
    if (!supabase) {
      setQuotaLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('get_my_quota_status');
      if (!error && data) {
        setQuota(data);
      }
    } catch {
      // Keep UI honest if quota RPC unavailable
    } finally {
      setQuotaLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQuota();
  }, [fetchQuota]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollCountRef.current = 0;
    pollErrorCountRef.current = 0;
  };

  const resetAll = () => {
    stopPolling();
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(null);
    setFileMeta(null);
    setLocalPreviewUrl(null);
    setValidationError(null);
    setStage('idle');
    setUploadProgress(null);
    setActiveJob(null);
    setResultUrl(null);
    setProcessError(null);
    setPollWarning(null);
    setDownloadError(null);
    idempotencyKeyRef.current = null;
    fetchQuota();
  };

  const handleFileSelected = async (file, immediateError) => {
    setValidationError(null);
    setProcessError(null);
    setPollWarning(null);
    setDownloadError(null);
    setResultUrl(null);
    setActiveJob(null);
    setStage('idle');
    setUploadProgress(null);
    idempotencyKeyRef.current = null;

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }

    if (immediateError) {
      setSelectedFile(null);
      setFileMeta(null);
      setValidationError(immediateError);
      return;
    }

    const result = await validateImageFileClient(file);
    if (!result.ok) {
      setSelectedFile(null);
      setFileMeta(null);
      setValidationError(result.message);
      return;
    }

    setSelectedFile(file);
    setFileMeta({
      name: file.name,
      format: result.format,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
    });
    setLocalPreviewUrl(URL.createObjectURL(file));
    idempotencyKeyRef.current = crypto.randomUUID();
  };

  const pollJobStatus = useCallback(
    async (jobId) => {
      pollCountRef.current += 1;
      if (pollCountRef.current > MAX_POLL_ATTEMPTS) {
        stopPolling();
        setStage('failed');
        setProcessError({
          code: 'POLL_TIMEOUT',
          message: 'This job is still running or took longer than expected. Check your History page shortly for the final status.',
        });
        fetchQuota();
        return;
      }

      try {
        const { data: jobRow, error } = await supabase
          .from('jobs')
          .select(
            'id, status, safe_error_code, original_filename, input_format, input_bytes, input_width, input_height, output_format, output_width, output_height, output_has_alpha, result_expires_at, result_deleted_at',
          )
          .eq('id', jobId)
          .single();

        if (error || !jobRow) {
          throw new Error('Unable to read job status.');
        }

        setActiveJob(jobRow);
        pollErrorCountRef.current = 0;
        setPollWarning(null);

        if (jobRow.status === 'completed') {
          stopPolling();
          setStage('preparing');
          const preview = await callEdgeFunction('job-asset-url', {
            body: { job_id: jobId, mode: 'preview', format: 'png' },
          });
          setResultUrl(preview.url);
          setStage('completed');
          fetchQuota();
          return;
        }

        if (jobRow.status === 'failed') {
          stopPolling();
          idempotencyKeyRef.current = null;
          setStage('failed');
          setProcessError({
            code: jobRow.safe_error_code || 'PROVIDER_ERROR',
            message: getSafeErrorMessage(jobRow.safe_error_code),
          });
          fetchQuota();
          return;
        }

        if (jobRow.status === 'expired') {
          stopPolling();
          idempotencyKeyRef.current = null;
          setStage('failed');
          setProcessError({
            code: 'RESULT_EXPIRED',
            message: getSafeErrorMessage('RESULT_EXPIRED'),
          });
          fetchQuota();
          return;
        }

        setStage(jobRow.status === 'validating' ? 'validating' : 'processing');
        pollTimerRef.current = setTimeout(() => pollJobStatus(jobId), POLL_INTERVAL_MS);
      } catch {
        pollErrorCountRef.current += 1;
        if (pollErrorCountRef.current >= 2) {
          setPollWarning('Having trouble checking job status right now. Retrying automatically.');
        }
        pollTimerRef.current = setTimeout(() => pollJobStatus(jobId), POLL_INTERVAL_MS);
      }
    },
    [fetchQuota],
  );

  const handleRemoveBackground = async () => {
    if (!selectedFile || !fileMeta) return;
    const isRetry = stage === 'failed';
    setProcessError(null);
    setPollWarning(null);
    setValidationError(null);
    setDownloadError(null);
    setStage('uploading');
    setUploadProgress({ loaded: 0, total: selectedFile.size });

    try {
      // Always generate a fresh idempotency key when retrying a failed attempt.
      const idempotencyKey = !isRetry && idempotencyKeyRef.current
        ? idempotencyKeyRef.current
        : crypto.randomUUID();
      idempotencyKeyRef.current = idempotencyKey;

      // 1. Create job, enforce quota atomically, receive restricted signed Cloudinary upload config
      const createRes = await callEdgeFunction('create-job', {
        headers: { 'X-Idempotency-Key': idempotencyKey },
        body: {
          idempotency_key: idempotencyKey,
          filename: fileMeta.name,
          format: fileMeta.format,
          bytes: fileMeta.bytes,
        },
      });

      if (createRes.quota) {
        setQuota(createRes.quota);
      }

      // 2. Upload image directly to Cloudinary using the restricted signed config
      const uploaded = await uploadToCloudinarySigned(
        createRes.upload,
        selectedFile,
        (loaded, total) => {
          setUploadProgress({ loaded, total });
        },
      );

      setUploadProgress(null);
      setStage('validating');

      // 3. Server verifies ownership, validates bytes/format/dimensions, and triggers n8n
      await callEdgeFunction('start-processing', {
        body: {
          job_id: createRes.job_id,
          asset_id: uploaded.public_id,
        },
      });

      setStage('processing');
      pollCountRef.current = 0;
      pollTimerRef.current = setTimeout(() => pollJobStatus(createRes.job_id), POLL_INTERVAL_MS);
    } catch (err) {
      stopPolling();
      // Reset idempotency key so the next click creates a fresh job instead of reusing a failed one.
      idempotencyKeyRef.current = null;
      setUploadProgress(null);
      setPollWarning(null);
      setStage('failed');
      setProcessError({
        code: err.code || 'PROCESSING_ERROR',
        message: err.message || 'Could not process this image. Your credit has been released if reserved.',
      });
      fetchQuota();
    }
  };

  const handleDownload = async (format) => {
    if (!activeJob?.id) return;
    setDownloadingFormat(format);
    setDownloadError(null);
    try {
      const res = await callEdgeFunction('job-asset-url', {
        body: { job_id: activeJob.id, mode: 'download', format },
      });
      const link = document.createElement('a');
      link.href = res.url;
      link.download = res.filename || `snapcut-result.${format}`;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setDownloadError(err.message || 'Could not generate download link. The result may have expired.');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const isBusy = stage === 'uploading' || stage === 'validating' || stage === 'processing' || stage === 'preparing';
  const quotaExhausted = quota && quota.total_available <= 0;

  const uploadPercent =
    uploadProgress && uploadProgress.total > 0
      ? Math.min(100, Math.round((uploadProgress.loaded / uploadProgress.total) * 100))
      : null;

  const stageLabel =
    stage === 'uploading'
      ? 'Uploading image'
      : stage === 'validating'
      ? 'Checking image file'
      : stage === 'processing'
      ? 'Removing background'
      : stage === 'preparing'
      ? 'Preparing download'
      : '';

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Remove background</h1>
          <p className="page-subtitle">
            Upload one static PNG, JPEG, or WebP image (max 20 MB, 10 megapixels).
          </p>
        </div>
      </div>

      <div className="workbench-layout">
        <div>
          {quotaExhausted && stage === 'idle' && (
            <div style={{ marginBottom: 16 }}>
              <StateNotice
                tone="warn"
                title="No credits remaining right now"
                message="You have used your available free allowance and credits. Free daily allowances reset at 00:00 UTC, or you can add credits on the Pricing page."
                action={
                  <Link to="/pricing" className="btn btn-primary btn-sm">
                    View pricing
                  </Link>
                }
              />
            </div>
          )}

          {validationError && (
            <div style={{ marginBottom: 16 }}>
              <StateNotice tone="danger" title="Image rejected" message={validationError} />
            </div>
          )}

          {stage === 'completed' && resultUrl ? (
            <ResultViewer
              originalUrl={localPreviewUrl}
              resultUrl={resultUrl}
              job={activeJob}
              onDownload={handleDownload}
              downloadingFormat={downloadingFormat}
              downloadError={downloadError}
              onReset={resetAll}
            />
          ) : !selectedFile ? (
            <div className="panel panel-pad">
              <Dropzone onFileSelected={handleFileSelected} disabled={isBusy} />
            </div>
          ) : (
            <div className="panel panel-pad">
              <div className="stage-frame">
                {localPreviewUrl && (
                  <img src={localPreviewUrl} alt={`Selected image: ${fileMeta?.name || ''}`} />
                )}
              </div>

              <div className="meta-strip">
                <span className="meta-item">
                  File: <strong>{fileMeta?.name}</strong>
                </span>
                <span className="meta-item">
                  Format: <strong>{fileMeta?.format?.toUpperCase()}</strong>
                </span>
                <span className="meta-item">
                  Size: <strong>{formatBytes(fileMeta?.bytes)}</strong>
                </span>
                <span className="meta-item">
                  Dimensions: <strong>{formatDimensions(fileMeta?.width, fileMeta?.height)}</strong>
                </span>
              </div>

              {isBusy && (
                <div style={{ marginTop: 16 }} role="status" aria-live="polite">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 500, fontSize: '0.94rem' }}>
                    <Loader2 size={16} className="spin" color="#187A5B" aria-hidden="true" />
                    <span>{stageLabel}</span>
                    {stage === 'uploading' && uploadPercent !== null && (
                      <span className="muted" style={{ marginLeft: 'auto', fontSize: '0.85rem' }}>
                        {formatBytes(uploadProgress.loaded)} / {formatBytes(uploadProgress.total)} ({uploadPercent}%)
                      </span>
                    )}
                  </div>
                  {stage === 'uploading' && uploadPercent !== null && (
                    <div className="progress-track" aria-label="Measured upload progress">
                      <div className="progress-fill" style={{ width: `${uploadPercent}%` }} />
                    </div>
                  )}
                  {pollWarning && (
                    <div style={{ marginTop: 12 }}>
                      <StateNotice tone="warn" title="Connection issue" message={pollWarning} />
                    </div>
                  )}
                </div>
              )}

              {stage === 'failed' && processError && (
                <div style={{ marginTop: 16 }}>
                  <StateNotice
                    tone={processError.code === 'QUOTA_EXHAUSTED' ? 'warn' : 'danger'}
                    title={processError.code === 'QUOTA_EXHAUSTED' ? 'Limit reached' : 'Processing failed'}
                    message={processError.message}
                    action={
                      processError.code === 'QUOTA_EXHAUSTED' ? (
                        <Link to="/pricing" className="btn btn-primary btn-sm">
                          View pricing
                        </Link>
                      ) : null
                    }
                  />
                </div>
              )}

              <div className="action-bar">
                <div className="action-group">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isBusy || quotaExhausted}
                    onClick={handleRemoveBackground}
                  >
                    <Scissors size={16} aria-hidden="true" />
                    {stage === 'failed' ? 'Try again' : 'Remove background'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isBusy}
                    onClick={resetAll}
                  >
                    <X size={16} aria-hidden="true" />
                    Choose another image
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <QuotaPanel quota={quota} loading={quotaLoading} />
      </div>
    </>
  );
}
