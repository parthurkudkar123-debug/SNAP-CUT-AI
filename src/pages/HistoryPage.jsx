import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, Loader2, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { callEdgeFunction } from '../lib/api';
import { formatDimensions, formatUtcDateTime, getSafeErrorMessage, isJobResultExpired } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { StateNotice } from '../components/StateNotice';
import { ConfirmDialog } from '../components/ConfirmDialog';

const PAGE_SIZE = 25;

export function HistoryPage() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [previewingId, setPreviewingId] = useState(null);
  const [previewModal, setPreviewModal] = useState(null); // { job, url }
  const [jobToDelete, setJobToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadJobs = useCallback(async (offset = 0, append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const { data, error: queryError } = await supabase
        .from('jobs')
        .select(
          'id, status, credit_source, safe_error_code, original_filename, input_format, input_width, input_height, output_format, output_width, output_height, output_has_alpha, result_expires_at, result_deleted_at, created_at',
        )
        .order('created_at', { ascending: false })
        .range(offset, offset + PAGE_SIZE);

      if (queryError) throw queryError;
      const rows = data || [];
      setHasMore(rows.length > PAGE_SIZE);
      const pageRows = rows.slice(0, PAGE_SIZE);
      setJobs((prev) => (append ? [...prev, ...pageRows] : pageRows));
    } catch {
      setError('Could not load your job history. Refresh the page and try again.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadJobs(0, false);
  }, [loadJobs]);

  const handlePreview = async (job) => {
    setActionError(null);
    setPreviewingId(job.id);
    try {
      const res = await callEdgeFunction('job-asset-url', {
        body: { job_id: job.id, mode: 'preview', format: 'png' },
      });
      setPreviewModal({ job, url: res.url });
    } catch (err) {
      setActionError(err.message || 'This preview is expired or unavailable.');
      loadJobs(0, false);
    } finally {
      setPreviewingId(null);
    }
  };

  const handleDownload = async (job, format = 'png') => {
    setActionError(null);
    setDownloadingId(`${job.id}:${format}`);
    try {
      const res = await callEdgeFunction('job-asset-url', {
        body: { job_id: job.id, mode: 'download', format },
      });
      const link = document.createElement('a');
      link.href = res.url;
      link.download = res.filename || `snapcut-result.${format}`;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setActionError(err.message || 'This asset is expired or unavailable.');
      loadJobs(0, false);
    } finally {
      setDownloadingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!jobToDelete) return;
    setDeleting(true);
    setActionError(null);
    try {
      await callEdgeFunction('delete-job', {
        body: { job_id: jobToDelete.id },
      });
      setJobs((prev) => prev.filter((item) => item.id !== jobToDelete.id));
      if (previewModal?.job?.id === jobToDelete.id) {
        setPreviewModal(null);
      }
      setJobToDelete(null);
    } catch (err) {
      setActionError(err.message || 'Could not delete this job record.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Job history</h1>
          <p className="page-subtitle">
            Metadata only. Processed results remain available for up to 24 hours, then are deleted automatically.
          </p>
        </div>
        <Link to="/app" className="btn btn-primary btn-sm">
          New removal
        </Link>
      </div>

      {actionError && (
        <div style={{ marginBottom: 16 }}>
          <StateNotice tone="danger" title="Action failed" message={actionError} />
        </div>
      )}

      {loading ? (
        <div className="panel panel-pad" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Loader2 size={16} className="spin" aria-hidden="true" />
          <span className="muted">Loading history...</span>
        </div>
      ) : error ? (
        <StateNotice tone="danger" title="Could not load history" message={error} />
      ) : jobs.length === 0 ? (
        <div className="panel panel-pad">
          <StateNotice
            tone="neutral"
            title="No jobs yet"
            message="Once you remove the background from an image, its status, dimensions, and expiry will appear here."
            action={
              <Link to="/app" className="btn btn-primary btn-sm">
                Remove a background
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <div className="panel table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Status</th>
                  <th>Dimensions</th>
                  <th>Created (UTC)</th>
                  <th>Result expiry</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => {
                  const expired = job.status === 'completed' && isJobResultExpired(job);
                  const displayStatus = expired ? 'expired' : job.status;
                  const canDownload = job.status === 'completed' && !expired;
                  const canDownloadWebp = canDownload && job.output_has_alpha !== false;

                  return (
                    <tr key={job.id}>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {job.original_filename || 'image'}
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          {job.input_format ? job.input_format.toUpperCase() : 'Unknown'} · {job.credit_source}
                        </div>
                        {job.status === 'failed' && job.safe_error_code && (
                          <div style={{ color: 'var(--danger)', fontSize: '0.8rem', marginTop: 4 }}>
                            {getSafeErrorMessage(job.safe_error_code)}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={displayStatus} />
                      </td>
                      <td>
                        {formatDimensions(
                          job.output_width || job.input_width,
                          job.output_height || job.input_height,
                        )}
                      </td>
                      <td className="muted">{formatUtcDateTime(job.created_at)}</td>
                      <td className="muted">
                        {job.status === 'completed' && !expired
                          ? formatUtcDateTime(job.result_expires_at)
                          : expired || job.status === 'expired'
                          ? 'Expired and deleted'
                          : 'Not applicable'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {canDownload && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={previewingId === job.id}
                              onClick={() => handlePreview(job)}
                              aria-label={`Preview result for ${job.original_filename || 'job'}`}
                            >
                              {previewingId === job.id ? (
                                <Loader2 size={14} className="spin" aria-hidden="true" />
                              ) : (
                                <Eye size={14} aria-hidden="true" />
                              )}
                              Preview
                            </button>
                          )}
                          {canDownload && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={downloadingId === `${job.id}:png`}
                              onClick={() => handleDownload(job, 'png')}
                            >
                              <Download size={14} aria-hidden="true" />
                              PNG
                            </button>
                          )}
                          {canDownloadWebp && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={downloadingId === `${job.id}:webp`}
                              onClick={() => handleDownload(job, 'webp')}
                            >
                              <Download size={14} aria-hidden="true" />
                              WebP
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setJobToDelete(job)}
                            aria-label={`Delete metadata for ${job.original_filename || 'job'}`}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loadingMore}
                onClick={() => loadJobs(jobs.length, true)}
              >
                {loadingMore ? (
                  <>
                    <Loader2 size={15} className="spin" aria-hidden="true" />
                    Loading more...
                  </>
                ) : (
                  'Load more'
                )}
              </button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(previewModal)}
        title={previewModal?.job?.original_filename || 'Result preview'}
        description={
          previewModal?.job
            ? `Expires ${formatUtcDateTime(previewModal.job.result_expires_at)}`
            : undefined
        }
        cancelLabel="Close"
        hideConfirm
        wide
        onClose={() => setPreviewModal(null)}
      >
        {previewModal && (
          <div>
            <div className="stage-frame checkerboard" style={{ maxHeight: 420 }}>
              <img
                src={previewModal.url}
                alt={`Processed transparent preview for ${previewModal.job.original_filename || 'image'}`}
                style={{ maxHeight: 400 }}
              />
            </div>
            <div className="action-group" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={downloadingId === `${previewModal.job.id}:png`}
                onClick={() => handleDownload(previewModal.job, 'png')}
              >
                <Download size={14} aria-hidden="true" />
                Download PNG
              </button>
              {previewModal.job.output_has_alpha !== false && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={downloadingId === `${previewModal.job.id}:webp`}
                  onClick={() => handleDownload(previewModal.job, 'webp')}
                >
                  <Download size={14} aria-hidden="true" />
                  Download WebP
                </button>
              )}
            </div>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(jobToDelete)}
        title="Delete job metadata?"
        description="This removes the job record from your history and deletes any remaining temporary image asset associated with it."
        confirmLabel="Delete record"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onClose={() => setJobToDelete(null)}
      />
    </>
  );
}
