import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

export function QuotaPanel({ quota, loading }) {
  return (
    <aside className="panel panel-pad" aria-label="Usage and credit balance">
      <h2 style={{ fontSize: '1.025rem', marginBottom: 4 }}>Available usage</h2>
      <p className="muted" style={{ fontSize: '0.825rem', marginBottom: 14 }}>
        One credit is reserved when processing starts, consumed on success, and released on failure.
      </p>

      {loading ? (
        <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
          <Loader2 size={15} className="spin" aria-hidden="true" />
          Loading quota...
        </div>
      ) : quota ? (
        <div>
          <div className="quota-row">
            <span className="muted">Free today (UTC)</span>
            <span className="quota-val">
              {Math.max(0, quota.free_daily_limit - quota.free_daily_used)} / {quota.free_daily_limit}
            </span>
          </div>
          <div className="quota-row">
            <span className="muted">Free this month (UTC)</span>
            <span className="quota-val">
              {Math.max(0, quota.free_monthly_limit - quota.free_monthly_used)} / {quota.free_monthly_limit}
            </span>
          </div>
          <div className="quota-row">
            <span className="muted">Subscription credits</span>
            <span className="quota-val">{quota.subscription_remaining}</span>
          </div>
          <div className="quota-row">
            <span className="muted">Purchased pack credits</span>
            <span className="quota-val">{quota.pack_remaining}</span>
          </div>
          <div className="quota-row">
            <span>Total available now</span>
            <span className="quota-val" style={{ color: 'var(--accent)' }}>
              {quota.total_available}
            </span>
          </div>
        </div>
      ) : (
        <p className="muted" style={{ fontSize: '0.875rem' }}>
          Quota information is currently unavailable.
        </p>
      )}

      <div style={{ marginTop: 16 }}>
        <Link to="/pricing" className="btn btn-secondary btn-sm btn-full">
          View plans and credits
        </Link>
      </div>
    </aside>
  );
}
