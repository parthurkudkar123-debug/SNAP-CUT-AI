import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { StateNotice } from '../components/StateNotice';
import { PasswordInput } from '../components/PasswordInput';

function parseRecoveryError() {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const queryParams = new URLSearchParams(window.location.search);

  const errorCode = hashParams.get('error_code') || queryParams.get('error_code');
  const error = hashParams.get('error') || queryParams.get('error');
  const errorDesc = hashParams.get('error_description') || queryParams.get('error_description');

  if (errorCode === 'otp_expired') {
    return 'This password reset link has expired or was already used. Request a new reset link below.';
  }
  if (error || errorDesc) {
    return errorDesc
      ? errorDesc.replace(/\+/g, ' ')
      : 'This password reset link is invalid. Request a new reset link below.';
  }
  return null;
}

export function ResetPasswordPage() {
  const { resetPasswordForEmail, updatePassword, isConfigured } = useAuth();
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [success, setSuccess] = useState(null);

  useEffect(() => {
    const linkError = parseRecoveryError();
    if (linkError) {
      setError(linkError);
      setIsRecoveryMode(false);
    }

    if (!supabase) return undefined;

    if (!linkError && window.location.hash.includes('type=recovery')) {
      setIsRecoveryMode(true);
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setError(null);
        setIsRecoveryMode(true);
      }
    });

    return () => {
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!email.trim() || !email.includes('@')) {
      setFieldErrors({ email: 'Enter a valid email address.' });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      await resetPasswordForEmail(email.trim());
      setSuccess('If an account exists for that email, a password reset link has been sent.');
    } catch (err) {
      setError(err.message || 'Could not send reset email. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const nextFieldErrors = {};
    if (newPassword.length < 8) {
      nextFieldErrors.newPassword = 'Use at least 8 characters for your new password.';
    }
    if (newPassword !== confirmPassword) {
      nextFieldErrors.confirmPassword = 'Passwords do not match.';
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await updatePassword(newPassword);
      setSuccess('Your password has been updated. You can now sign in with your new password.');
    } catch (err) {
      setError(err.message || 'Could not update password. Request a new reset link and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="panel panel-pad">
        <h1 style={{ fontSize: '1.5rem', marginBottom: 6 }}>
          {isRecoveryMode ? 'Set a new password' : 'Reset password'}
        </h1>
        <p className="muted" style={{ fontSize: '0.925rem', marginBottom: 20 }}>
          {isRecoveryMode
            ? 'Enter a new password for your SnapCut AI account.'
            : 'Enter your account email and we will send you a password reset link.'}
        </p>

        {!isConfigured && (
          <div style={{ marginBottom: 16 }}>
            <StateNotice
              tone="warn"
              title="Authentication not configured"
              message="Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to enable password reset."
            />
          </div>
        )}

        {error && (
          <div style={{ marginBottom: 16 }}>
            <StateNotice tone="danger" title="Reset issue" message={error} />
          </div>
        )}

        {success ? (
          <StateNotice
            tone="accent"
            title={isRecoveryMode ? 'Password updated' : 'Check your inbox'}
            message={success}
            action={
              <Link to="/login" className="btn btn-primary btn-sm">
                Return to sign in
              </Link>
            }
          />
        ) : isRecoveryMode ? (
          <form className="form-stack" onSubmit={handleSetNewPassword} noValidate>
            <div className="field">
              <label htmlFor="new-password">New password</label>
              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (fieldErrors.newPassword) setFieldErrors((prev) => ({ ...prev, newPassword: null }));
                }}
                ariaInvalid={Boolean(fieldErrors.newPassword)}
                ariaDescribedBy={fieldErrors.newPassword ? 'new-password-error' : 'new-password-hint'}
              />
              {fieldErrors.newPassword ? (
                <span id="new-password-error" className="field-error" role="alert">
                  {fieldErrors.newPassword}
                </span>
              ) : (
                <span id="new-password-hint" className="field-hint">
                  Use at least 8 characters.
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="confirm-new-password">Confirm new password</label>
              <PasswordInput
                id="confirm-new-password"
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
                ariaDescribedBy={fieldErrors.confirmPassword ? 'confirm-new-password-error' : undefined}
              />
              {fieldErrors.confirmPassword && (
                <span id="confirm-new-password-error" className="field-error" role="alert">
                  {fieldErrors.confirmPassword}
                </span>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={submitting || !isConfigured}>
              {submitting ? 'Updating password...' : 'Update password'}
            </button>
          </form>
        ) : (
          <form className="form-stack" onSubmit={handleRequestReset} noValidate>
            <div className="field">
              <label htmlFor="reset-email">Email address</label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: null }));
                }}
                aria-invalid={fieldErrors.email ? 'true' : undefined}
                aria-describedby={fieldErrors.email ? 'reset-email-error' : undefined}
                className={fieldErrors.email ? 'input-invalid' : undefined}
              />
              {fieldErrors.email && (
                <span id="reset-email-error" className="field-error" role="alert">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={submitting || !isConfigured}>
              {submitting ? 'Sending link...' : 'Send reset link'}
            </button>
          </form>
        )}

        <hr className="divider" />
        <p className="muted" style={{ fontSize: '0.9rem', textAlign: 'center' }}>
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
