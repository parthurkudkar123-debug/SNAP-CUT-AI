import { Link } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';

export function NotFoundPage() {
  return (
    <div className="auth-wrapper" style={{ textAlign: 'center' }}>
      <div className="panel panel-pad">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
          <BrandLogo size={36} showWordmark={false} />
        </div>
        <div className="muted" style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
          Error 404
        </div>
        <h1 style={{ fontSize: '1.5rem', marginBottom: 8 }}>Page not found</h1>
        <p className="muted" style={{ marginBottom: 20 }}>
          The page you requested does not exist or may have moved.
        </p>
        <div className="action-group" style={{ justifyContent: 'center' }}>
          <Link to="/" className="btn btn-primary">
            Go to home
          </Link>
          <Link to="/app" className="btn btn-secondary">
            Open image tool
          </Link>
        </div>
      </div>
    </div>
  );
}
