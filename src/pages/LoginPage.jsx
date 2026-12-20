import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { StateNotice } from '../components/StateNotice';
import { PasswordInput } from '../components/PasswordInput';

function parseAuthCallbackNotice() {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const queryParams = new URLSearchParams(window.location.search);

  const errorDesc = hashParams.get('error_description') || queryParams.get('error_description');
  const errorCode = hashParams.get('error_code') || queryParams.get('error_code');
  if (errorDesc || errorCode) {
    return {
      tone: 'danger',
      title: 'Verification link issue',
      message: errorDesc
        ? errorDesc.replace(/\+/g, ' ')
        : 'This verification link is invalid or has expired. Sign in below or request a new link.',
    };
  }

  const type = hashParams.get('type') || queryParams.get('type');
  if (type === 'signup' || type === 'email' || queryParams.get('verified') === '1') {
    return {
      tone: 'accent',
      title: 'Email verified',
      message: 'Your email address has been confirmed. Sign in below to start removing backgrounds.',
    };
  }

  return null;
}

export function LoginPage() {
  const { user, loading, isEmailVerified, signIn, resendVerification, isConfigured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = location.state?.from || '/app';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [callbackNotice, setCallbackNotice] = useState(null);
  const [needsVerificationResend, setNeedsVerificationResend] = useState(false);
  const [resendState, setResendState] = useState('idle');

  useEffect(() => {
    const notice = parseAuthCallbackNotice();
    if (notice) {
      setCallbackNotice(notice);
    }
  }, []);

  if (!loading && user && isEmailVerified) {
    return <Navigate to={destination} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setNeedsVerificationResend(false);
    setResendState('idle');

    const nextFieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      nextFieldErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextFieldErrors.password = 'Enter your password.';
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await signIn(trimmedEmail, password);
      navigate(destination, { replace: true });
    } catch (err) {
      const msg = err.message || 'Sign-in failed. Check your email and password and try again.';
      const unconfirmed = msg.toLowerCase().includes('email not confirmed');
      if (unconfirmed) {
        setNeedsVerificationResend(true);
        setError('Your email address is not confirmed yet. Open the link in your inbox or resend it below.');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;
    setResendState('sending');
    try {
      await resendVerification(trimmedEmail);
      setResendState('sent');
    } catch {
      setResendState('error');
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="panel panel-pad">
        <h1 style={{ fontSize: '1.5rem', marginBottom: 6 }}>Sign in</h1>
        <p className="muted" style={{ fontSize: '0.925rem', marginBottom: 20 }}>
          Access your background removal workbench, history, and account credits.
        </p>

        {!isConfigured && (
          <div style={{ marginBottom: 16 }}>
            <StateNotice
              tone="warn"
              title="Authentication not configured"
              message="Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to enable sign-in."
            />
          </div>
        )}

        {callbackNotice && (
          <div style={{ marginBottom: 16 }}>
            <StateNotice
              tone={callbackNotice.tone}
              title={callbackNotice.title}
              message={callbackNotice.message}
            />
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {error && (
            <StateNotice
              tone={needsVerificationResend ? 'warn' : 'danger'}
              title={needsVerificationResend ? 'Email verification required' : 'Could not sign in'}
              message={error}
              action={
                needsVerificationResend ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={resendState === 'sending'}
                    onClick={handleResend}
                  >
                    {resendState === 'sending' ? 'Sending...' : 'Resend confirmation email'}
                  </button>
                ) : null
              }
            />
          )}

          {resendState === 'sent' && (
            <StateNotice
              tone="accent"
              title="Confirmation email sent"
              message="Check your inbox and spam folder for the verification link."
            />
          )}
          {resendState === 'error' && (
            <StateNotice
              tone="danger"
              title="Could not resend email"
              message="Wait a moment and try again."
            />
          )}

          <div className="field">
            <label htmlFor="login-email">Email address</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: null }));
              }}
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              className={fieldErrors.email ? 'input-invalid' : undefined}
            />
            {fieldErrors.email && (
              <span id="login-email-error" className="field-error" role="alert">
                {fieldErrors.email}
              </span>
            )}
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="login-password">Password</label>
              <Link to="/reset-password" style={{ fontSize: '0.85rem' }}>
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: null }));
              }}
              ariaInvalid={Boolean(fieldErrors.password)}
              ariaDescribedBy={fieldErrors.password ? 'login-password-error' : undefined}
            />
            {fieldErrors.password && (
              <span id="login-password-error" className="field-error" role="alert">
                {fieldErrors.password}
              </span>
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={submitting || !isConfigured}
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <hr className="divider" />
        <p className="muted" style={{ fontSize: '0.9rem', textAlign: 'center' }}>
          Need an account? <Link to="/signup">Create one</Link>
        </p>
      </div>
    </div>
  );
}
