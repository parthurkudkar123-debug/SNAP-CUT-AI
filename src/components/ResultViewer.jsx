import { useState } from 'react';
import { Download, RotateCcw, Loader2 } from 'lucide-react';
import { formatDimensions, formatUtcDateTime } from '../lib/format';
import { StateNotice } from './StateNotice';

export function ResultViewer({
  originalUrl,
  resultUrl,
  job,
  onDownload,
  downloadingFormat,
  downloadError,
  onReset,
}) {
  const [view, setView] = useState('after');
  const canDownloadWebp = job?.output_has_alpha !== false;

  return (
    <div className="panel panel-pad">
      <div className="action-bar" style={{ marginTop: 0, marginBottom: 14 }}>
        <div>
          <h2 style={{ fontSize: '1.15rem' }}>Result ready</h2>
          <p className="muted" style={{ fontSize: '0.875rem' }}>
            Transparent output previewed on a checkerboard grid.
          </p>
        </div>

        <div className="view-toggle" role="group" aria-label="Image comparison toggle">
          <button
            type="button"
            aria-pressed={view === 'before'}
            onClick={() => setView('before')}
          >
            Original
          </button>
          <button
            type="button"
            aria-pressed={view === 'after'}
            onClick={() => setView('after')}
          >
            Background removed
          </button>
        </div>
      </div>

      <div className={`stage-frame${view === 'after' ? ' checkerboard' : ''}`}>
        {view === 'before' ? (
          originalUrl ? (
            <img src={originalUrl} alt="Original uploaded image" />
          ) : (
            <p className="muted">Original preview is only kept in the current browser tab.</p>
          )
        ) : (
          <img src={resultUrl} alt="Processed image with transparent background" />
        )}
      </div>

      <div className="meta-strip">
        <span className="meta-item">
          Dimensions: <strong>{formatDimensions(job?.output_width || job?.input_width, job?.output_height || job?.input_height)}</strong>
        </span>
        <span className="meta-item">
          Format: <strong>Transparent PNG{canDownloadWebp ? ' / WebP' : ''}</strong>
        </span>
        <span className="meta-item">
          Expires: <strong>{formatUtcDateTime(job?.result_expires_at)}</strong>
        </span>
      </div>

      {downloadError && (
        <div style={{ marginTop: 14 }}>
          <StateNotice tone="danger" title="Download failed" message={downloadError} />
        </div>
      )}

      <div className="action-bar">
        <div className="action-group">
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(downloadingFormat)}
            onClick={() => onDownload('png')}
          >
            {downloadingFormat === 'png' ? (
              <Loader2 size={16} className="spin" aria-hidden="true" />
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
            Download PNG
          </button>

          {canDownloadWebp && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={Boolean(downloadingFormat)}
              onClick={() => onDownload('webp')}
            >
              {downloadingFormat === 'webp' ? (
                <Loader2 size={16} className="spin" aria-hidden="true" />
              ) : (
                <Download size={16} aria-hidden="true" />
              )}
              Download WebP
            </button>
          )}
        </div>

        <button type="button" className="btn btn-secondary" onClick={onReset}>
          <RotateCcw size={16} aria-hidden="true" />
          Process another image
        </button>
      </div>
    </div>
  );
}
