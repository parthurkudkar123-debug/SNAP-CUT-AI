import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { MailCheck, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { StateNotice } from './StateNotice';

export function ProtectedRoute({ children }) {
  const { user, loading, isConfigured, isEmailVerified, resendVerification, signOut } = useAuth();
  const location = useLocation();
  const [resendState, setResendState] = useState('idle');

  if (loading) {
    return (
      <div className="panel panel-pad" role="status" aria-live="polite" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Loader2 size={18} className="spin" aria-hidden="true" />
        <span>Checking account session...</span>
      </div>
    );
  }

  if (!isConfigured) {
    return (
      <StateNotice
        tone="warn"
        title="Backend configuration required"
        message="Supabase connection variables (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY) are not configured in this environment. Account access and image processing are disabled until configured."
      />
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!isEmailVerified) {
    const handleResend = async () => {
      setResendState('sending');
      try {
        await resendVerification(user.email);
        setResendState('sent');
      } catch {
        setResendState('error');
      }
    };

    return (
      <div className="auth-wrapper">
        <div className="panel panel-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <MailCheck size={22} color="#187A5B" aria-hidden="true" />
            <h1 style={{ fontSize: '1.35rem' }}>Verify your email address</h1>
          </div>
          <p className="muted" style={{ marginBottom: 16 }}>
            A verified email address is required before accessing background removal, history, or billing. Check the inbox for <strong>{user.email}</strong> and open the confirmation link.
          </p>
          {resendState === 'sent' && (
            <div style={{ marginBottom: 14 }}>
              <StateNotice tone="accent" title="Confirmation email sent" message="Check your inbox and spam folder for the verification link." />
            </div>
          )}
          {resendState === 'error' && (
            <div style={{ marginBottom: 14 }}>
              <StateNotice tone="danger" title="Could not resend email" message="Wait a minute and try again." />
            </div>
          )}
          <div className="action-group">
            <button type="button" className="btn btn-primary" onClick={handleResend} disabled={resendState === 'sending'}>
              {resendState === 'sending' ? 'Sending...' : 'Resend confirmation email'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
