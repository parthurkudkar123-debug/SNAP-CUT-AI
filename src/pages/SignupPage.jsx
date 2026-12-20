import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { StateNotice } from '../components/StateNotice';
import { PasswordInput } from '../components/PasswordInput';

export function SignupPage() {
  const { user, loading, isEmailVerified, signUp, isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [done, setDone] = useState(false);

  if (!loading && user && isEmailVerified) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const nextFieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      nextFieldErrors.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      nextFieldErrors.password = 'Choose a password with at least 8 characters.';
    }
    if (password !== confirmPassword) {
      nextFieldErrors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await signUp(trimmedEmail, password);
      setDone(true);
    } catch (err) {
      setError(err.message || 'Could not create your account. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="panel panel-pad">
        <h1 style={{ fontSize: '1.5rem', marginBottom: 6 }}>Create an account</h1>
        <p className="muted" style={{ fontSize: '0.925rem', marginBottom: 20 }}>
          Verify your email address to start removing image backgrounds.
        </p>

        {!isConfigured && (
          <div style={{ marginBottom: 16 }}>
            <StateNotice
              tone="warn"
              title="Authentication not configured"
              message="Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to enable account registration."
            />
          </div>
        )}

        {done ? (
          <StateNotice
            tone="accent"
            title="Check your email"
            message={`We sent a confirmation link to ${email.trim()}. Open that link to verify your account, then sign in.`}
            action={
              <Link to="/login" className="btn btn-primary btn-sm">
                Go to sign in
              </Link>
            }
          />
        ) : (
          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {error && <StateNotice tone="danger" title="Sign-up failed" message={error} />}

            <div className="field">
              <label htmlFor="signup-email">Email address</label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: null }));
                }}
                aria-invalid={fieldErrors.email ? 'true' : undefined}
                aria-describedby={fieldErrors.email ? 'signup-email-error' : undefined}
                className={fieldErrors.email ? 'input-invalid' : undefined}
              />
              {fieldErrors.email && (
                <span id="signup-email-error" className="field-error" role="alert">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="signup-password">Password</label>
              <PasswordInput
                id="signup-password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: null }));
                }}
                ariaInvalid={Boolean(fieldErrors.password)}
                ariaDescribedBy={fieldErrors.password ? 'signup-password-error' : 'signup-password-hint'}
              />
              {fieldErrors.password ? (
                <span id="signup-password-error" className="field-error" role="alert">
                  {fieldErrors.password}
                </span>
              ) : (
                <span id="signup-password-hint" className="field-hint">
                  Use at least 8 characters.
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="signup-confirm">Confirm password</label>
              <PasswordInput
                id="signup-confirm"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: null }));
                  }
                }}
                ariaInvalid={Boolean(fieldErrors.confirmPassword)}
                ariaDescribedBy={fieldErrors.confirmPassword ? 'signup-confirm-error' : undefined}
              />
              {fieldErrors.confirmPassword && (
                <span id="signup-confirm-error" className="field-error" role="alert">
                  {fieldErrors.confirmPassword}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={submitting || !isConfigured}
            >
              {submitting ? 'Creating account...' : 'Create account'}
            </button>

            <p className="muted" style={{ fontSize: '0.85rem', textAlign: 'center' }}>
              By creating an account, you agree to the <Link to="/terms">Terms and conditions</Link> and <Link to="/privacy">Privacy policy</Link>.
            </p>
          </form>
        )}

        <hr className="divider" />
        <p className="muted" style={{ fontSize: '0.9rem', textAlign: 'center' }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
