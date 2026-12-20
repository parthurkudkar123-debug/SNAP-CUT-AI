import { Link } from 'react-router-dom';
import { Upload, Scissors, Download, ShieldCheck, Trash2, FileImage } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <>
      <section className="hero" aria-labelledby="hero-heading">
        <div>
          <h1 id="hero-heading" className="hero-title">
            Remove image backgrounds. Keep the subject.
          </h1>
          <p className="hero-copy">
            Upload one PNG, JPEG, or WebP image, run background removal, preview the transparent cutout on a checkerboard, and download it. Built for e-commerce sellers, designers, creators, students, and small businesses who want a focused tool without complex editing software.
          </p>
          <div className="hero-actions">
            <Link to={user ? '/app' : '/signup'} className="btn btn-primary btn-lg">
              Start removing backgrounds
            </Link>
            {!user && (
              <Link to="/login" className="btn btn-secondary btn-lg">
                Sign in
              </Link>
            )}
          </div>
        </div>

        <div className="workbench-preview" aria-label="Technical specifications">
          <ul className="preview-spec-list">
            <li className="preview-spec-item">
              <div className="preview-spec-icon">
                <FileImage size={18} aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Accepted formats and limits</div>
                <div className="muted" style={{ fontSize: '0.875rem' }}>
                  Static PNG, JPEG, or WebP up to 20 MB and 10 megapixels. One image per job.
                </div>
              </div>
            </li>
            <li className="preview-spec-item">
              <div className="preview-spec-icon">
                <Scissors size={18} aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Transparent output only</div>
                <div className="muted" style={{ fontSize: '0.875rem' }}>
                  Download transparent PNG or transparency-preserving WebP. No JPEG cutouts.
                </div>
              </div>
            </li>
            <li className="preview-spec-item">
              <div className="preview-spec-icon">
                <Trash2 size={18} aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Short-lived private storage</div>
                <div className="muted" style={{ fontSize: '0.875rem' }}>
                  Source files are deleted after processing completes or fails. Results expire within 24 hours.
                </div>
              </div>
            </li>
            <li className="preview-spec-item">
              <div className="preview-spec-icon">
                <ShieldCheck size={18} aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Verified account required</div>
                <div className="muted" style={{ fontSize: '0.875rem' }}>
                  Sign in with a confirmed email account to protect quotas and keep your files private.
                </div>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="how-it-works-heading" style={{ marginTop: 24 }}>
        <h2 id="how-it-works-heading" style={{ fontSize: '1.35rem' }}>
          How it works
        </h2>
        <div className="steps-grid">
          <div className="step-card">
            <div className="step-num">Step 1</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Upload size={17} color="#187A5B" aria-hidden="true" />
              <h3>Upload one image</h3>
            </div>
            <p>
              Pick or drop a static PNG, JPEG, or WebP file to inspect its local preview, format, size, and dimensions before submitting.
            </p>
          </div>
          <div className="step-card">
            <div className="step-num">Step 2</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Scissors size={17} color="#187A5B" aria-hidden="true" />
              <h3>Remove background</h3>
            </div>
            <p>
              SnapCut AI validates the image server-side, reserves one credit, removes the background, and deletes the original source file right after.
            </p>
          </div>
          <div className="step-card">
            <div className="step-num">Step 3</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Download size={17} color="#187A5B" aria-hidden="true" />
              <h3>Preview and download</h3>
            </div>
            <p>
              Compare the original and transparent result using the before/after toggle, then download your PNG or supported WebP before it expires.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
