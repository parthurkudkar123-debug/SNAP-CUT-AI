import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, LogOut, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { callEdgeFunction } from '../lib/api';
import { formatUtcDateTime } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { StateNotice } from '../components/StateNotice';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PasswordInput } from '../components/PasswordInput';

function formatLedgerType(type) {
  if (type === 'free') return 'Free allowance';
  if (type === 'subscription') return 'Monthly subscription';
  if (type === 'pack') return 'Credit pack';
  return type;
}

function formatLedgerState(state) {
  if (state === 'granted') return 'Added';
  if (state === 'reserved') return 'Reserved';
  if (state === 'consumed') return 'Used';
  if (state === 'released') return 'Released';
  if (state === 'expired') return 'Expired';
  return state;
}

export function AccountPage() {
  const { user, signOut, updatePassword } = useAuth();
  const navigate = useNavigate();

  const [quota, setQuota] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordNotice, setPasswordNotice] = useState(null);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadAccountData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: quotaData }, { data: subData }, { data: ledgerData }] = await Promise.all([
        supabase.rpc('get_my_quota_status'),
        supabase
          .from('subscriptions')
          .select('status, razorpay_plan_id, current_start, current_end, cancel_at_period_end')
          .maybeSingle(),
        supabase
          .from('usage_ledger')
          .select('id, credit_type, quantity, reservation_state, note, created_at')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      if (quotaData) setQuota(quotaData);
      setSubscription(subData || null);
      setLedger(ledgerData || []);
    } catch {
      setNotice({ tone: 'danger', title: 'Could not load account details', message: 'Refresh the page and try again.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccountData();
  }, [loadAccountData]);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordNotice(null);

    const nextErrors = {};
    if (newPassword.length < 8) {
      nextErrors.newPassword = 'Use at least 8 characters.';
    }
    if (newPassword !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    setPasswordErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setUpdatingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice({
        tone: 'accent',
        title: 'Password updated',
        message: 'Your account password has been changed.',
      });
    } catch (err) {
      setPasswordNotice({
        tone: 'danger',
        title: 'Could not update password',
        message: err.message || 'Sign out and back in, then try again.',
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    setNotice(null);
    try {
      const res = await callEdgeFunction('cancel-subscription', { body: {} });
      setNotice({
        tone: 'accent',
        title: 'Cancellation scheduled',
        message: res.message || 'Your subscription will stop renewing at the end of the current billing cycle.',
      });
      setCancelOpen(false);
      await loadAccountData();
    } catch (err) {
      setNotice({
        tone: 'danger',
        title: 'Could not cancel subscription',
        message: err.message || 'Try again later.',
      });
      setCancelOpen(false);
    } finally {
      setCancelling(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setNotice(null);
    try {
      await callEdgeFunction('delete-account', {
        body: { confirmation: 'DELETE MY ACCOUNT' },
      });
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      setNotice({
        tone: 'danger',
        title: 'Account deletion failed',
        message: err.message || 'Could not delete your account right now. Try again later.',
      });
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const canCancelSub =
    subscription &&
    ['active', 'authenticated', 'pending', 'paused'].includes(subscription.status) &&
    !subscription.cancel_at_period_end;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Account and billing</h1>
          <p className="page-subtitle">Signed in as {user?.email}</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            await signOut();
            navigate('/');
          }}
        >
          <LogOut size={15} aria-hidden="true" />
          Sign out
        </button>
      </div>

      {notice && (
        <div style={{ marginBottom: 18 }}>
          <StateNotice tone={notice.tone} title={notice.title} message={notice.message} />
        </div>
      )}

      {loading ? (
        <div className="panel panel-pad" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Loader2 size={16} className="spin" aria-hidden="true" />
          <span className="muted">Loading account details...</span>
        </div>
      ) : (
        <div className="form-stack" style={{ gap: 20 }}>
          {/* Usage & Credits */}
          <section className="panel panel-pad" aria-labelledby="usage-heading">
            <div className="action-bar" style={{ marginTop: 0, marginBottom: 12 }}>
              <h2 id="usage-heading" style={{ fontSize: '1.15rem' }}>Usage and credits</h2>
              <Link to="/pricing" className="btn btn-secondary btn-sm">
                Add credits or subscribe
              </Link>
            </div>

            {quota ? (
              <div>
                <div className="quota-row">
                  <span className="muted">Free daily removals remaining (UTC)</span>
                  <span className="quota-val">
                    {Math.max(0, quota.free_daily_limit - quota.free_daily_used)} / {quota.free_daily_limit}
                  </span>
                </div>
                <div className="quota-row">
                  <span className="muted">Free monthly removals remaining (UTC)</span>
                  <span className="quota-val">
                    {Math.max(0, quota.free_monthly_limit - quota.free_monthly_used)} / {quota.free_monthly_limit}
                  </span>
                </div>
                <div className="quota-row">
                  <span className="muted">Monthly subscription credits remaining</span>
                  <span className="quota-val">{quota.subscription_remaining}</span>
                </div>
                <div className="quota-row">
                  <span className="muted">Purchased credit pack balance</span>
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
              <p className="muted">Quota details are currently unavailable.</p>
            )}
          </section>

          {/* Subscription Status */}
          <section className="panel panel-pad" aria-labelledby="sub-heading">
            <h2 id="sub-heading" style={{ fontSize: '1.15rem', marginBottom: 12 }}>
              Subscription status
            </h2>

            {subscription ? (
              <div>
                <div className="quota-row">
                  <span className="muted">Status</span>
                  <StatusBadge status={subscription.status} />
                </div>
                <div className="quota-row">
                  <span className="muted">Current period end</span>
                  <span className="quota-val">
                    {subscription.current_end ? formatUtcDateTime(subscription.current_end) : 'Unavailable'}
                  </span>
                </div>
                <div className="quota-row">
                  <span className="muted">Renewal</span>
                  <span className="quota-val">
                    {subscription.cancel_at_period_end ? 'Cancels at period end' : 'Renews monthly'}
                  </span>
                </div>

                {canCancelSub && (
                  <div style={{ marginTop: 16 }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setCancelOpen(true)}
                    >
                      Cancel subscription at period end
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="muted">
                No active monthly subscription. You are using the free tier and any purchased credit packs.
              </p>
            )}

            <p className="muted" style={{ fontSize: '0.85rem', marginTop: 14 }}>
              Payment receipts are sent by Razorpay to the email address used during checkout.
            </p>
          </section>

          {/* Recent Credit Ledger */}
          <section className="panel panel-pad" aria-labelledby="ledger-heading">
            <h2 id="ledger-heading" style={{ fontSize: '1.15rem', marginBottom: 12 }}>
              Recent credit activity
            </h2>
            {ledger.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.925rem' }}>
                No credit transactions or usage records yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Change</th>
                      <th>State</th>
                      <th>Details</th>
                      <th>Date (UTC)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((row) => (
                      <tr key={row.id}>
                        <td>{formatLedgerType(row.credit_type)}</td>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {row.quantity > 0 ? `+${row.quantity}` : row.quantity}
                        </td>
                        <td>{formatLedgerState(row.reservation_state)}</td>
                        <td className="muted">{row.note || 'Background removal'}</td>
                        <td className="muted">{formatUtcDateTime(row.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Change Password */}
          <section className="panel panel-pad" aria-labelledby="password-heading">
            <h2 id="password-heading" style={{ fontSize: '1.15rem', marginBottom: 6 }}>
              Change password
            </h2>
            <p className="muted" style={{ fontSize: '0.925rem', marginBottom: 16 }}>
              Update the password for your signed-in account.
            </p>

            {passwordNotice && (
              <div style={{ marginBottom: 14 }}>
                <StateNotice
                  tone={passwordNotice.tone}
                  title={passwordNotice.title}
                  message={passwordNotice.message}
                />
              </div>
            )}

            <form className="form-stack" style={{ maxWidth: 420 }} onSubmit={handlePasswordChange} noValidate>
              <div className="field">
                <label htmlFor="account-new-password">New password</label>
                <PasswordInput
                  id="account-new-password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordErrors.newPassword) {
                      setPasswordErrors((prev) => ({ ...prev, newPassword: null }));
                    }
                  }}
                  ariaInvalid={Boolean(passwordErrors.newPassword)}
                  ariaDescribedBy={passwordErrors.newPassword ? 'account-new-password-error' : 'account-new-password-hint'}
                />
                {passwordErrors.newPassword ? (
                  <span id="account-new-password-error" className="field-error" role="alert">
                    {passwordErrors.newPassword}
                  </span>
                ) : (
                  <span id="account-new-password-hint" className="field-hint">
                    Use at least 8 characters.
                  </span>
                )}
              </div>

              <div className="field">
                <label htmlFor="account-confirm-password">Confirm new password</label>
                <PasswordInput
                  id="account-confirm-password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordErrors.confirmPassword) {
                      setPasswordErrors((prev) => ({ ...prev, confirmPassword: null }));
                    }
                  }}
                  ariaInvalid={Boolean(passwordErrors.confirmPassword)}
                  ariaDescribedBy={passwordErrors.confirmPassword ? 'account-confirm-password-error' : undefined}
                />
                {passwordErrors.confirmPassword && (
                  <span id="account-confirm-password-error" className="field-error" role="alert">
                    {passwordErrors.confirmPassword}
                  </span>
                )}
              </div>

              <div>
                <button type="submit" className="btn btn-secondary btn-sm" disabled={updatingPassword}>
                  {updatingPassword ? 'Updating...' : 'Update password'}
                </button>
              </div>
            </form>
          </section>

          {/* Account Deletion */}
          <section className="panel panel-pad" aria-labelledby="danger-heading">
            <h2 id="danger-heading" style={{ fontSize: '1.15rem', marginBottom: 6 }}>
              Delete account
            </h2>
            <p className="muted" style={{ fontSize: '0.925rem', marginBottom: 16 }}>
              Deleting your account cancels any active Razorpay subscription, removes remaining private image assets from Cloudinary, and deletes your profile, job metadata, and credit records. This action cannot be undone.
            </p>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setDeletePhrase('');
                setDeleteOpen(true);
              }}
            >
              <Trash2 size={15} aria-hidden="true" />
              Delete my account
            </button>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel monthly subscription?"
        description="Your subscription will remain active until the end of the current paid billing cycle and will not renew after that. Purchased credit pack balances remain available."
        confirmLabel="Cancel at period end"
        danger
        busy={cancelling}
        onConfirm={handleCancelSubscription}
        onClose={() => setCancelOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Permanently delete your account?"
        description="Type DELETE MY ACCOUNT below to confirm. Remaining temporary images, job metadata, and unused credits will be permanently deleted."
        confirmLabel="Permanently delete"
        danger
        busy={deleting}
        disableConfirm={deletePhrase !== 'DELETE MY ACCOUNT'}
        onConfirm={handleDeleteAccount}
        onClose={() => setDeleteOpen(false)}
      >
        <div className="field">
          <label htmlFor="delete-confirm-input">Confirmation phrase</label>
          <input
            id="delete-confirm-input"
            type="text"
            autoComplete="off"
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
            placeholder="DELETE MY ACCOUNT"
          />
        </div>
      </ConfirmDialog>
    </>
  );
}
