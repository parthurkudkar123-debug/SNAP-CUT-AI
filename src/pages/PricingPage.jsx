import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { callEdgeFunction } from '../lib/api';
import { formatCurrencyAmount } from '../lib/format';
import { StateNotice } from '../components/StateNotice';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PricingPage() {
  const { user, isEmailVerified, isConfigured } = useAuth();
  const navigate = useNavigate();

  const [plans, setPlans] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [busyKind, setBusyKind] = useState(null);
  const [checkoutNotice, setCheckoutNotice] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!isConfigured) {
        setLoading(false);
        return;
      }
      try {
        const data = await callEdgeFunction('billing-plans', {
          method: 'GET',
          requireAuth: false,
        });
        if (active) setPlans(data);
      } catch (err) {
        if (active) setLoadError(err.message || 'Unable to load current pricing configuration.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [isConfigured]);

  const handleCheckout = async (kind) => {
    setCheckoutNotice(null);

    if (!user) {
      navigate('/login', { state: { from: '/pricing' } });
      return;
    }
    if (!isEmailVerified) {
      setCheckoutNotice({
        tone: 'warn',
        title: 'Email verification required',
        message: 'Confirm your email address before purchasing credits or starting a subscription.',
      });
      return;
    }

    setBusyKind(kind);
    try {
      const sdkReady = await loadRazorpayScript();
      if (!sdkReady || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout. Check your network connection and try again.');
      }

      const orderData = await callEdgeFunction('create-checkout', {
        body: { kind },
      });

      const options = {
        key: orderData.key_id,
        name: orderData.name || 'SnapCut AI',
        description: orderData.description,
        prefill: {
          email: user.email || '',
        },
        theme: { color: '#187A5B' },
        handler: async (response) => {
          setCheckoutNotice({
            tone: 'warn',
            title: 'Payment submitted, awaiting verification',
            message: 'Verifying checkout signature with the server. Credits are only applied after a verified Razorpay webhook event.',
          });
          try {
            await callEdgeFunction('verify-checkout', {
              body: {
                kind,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_subscription_id: response.razorpay_subscription_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            setCheckoutNotice({
              tone: 'accent',
              title: 'Waiting for webhook confirmation',
              message: 'Your checkout signature was verified. Your balance in Account will update once Razorpay delivers the confirmed payment webhook event.',
            });
          } catch (verifyErr) {
            setCheckoutNotice({
              tone: 'danger',
              title: 'Payment verification pending or failed',
              message: verifyErr.message || 'Credits are only added after a valid Razorpay payment event. Check your Account page shortly.',
            });
          } finally {
            setBusyKind(null);
          }
        },
        modal: {
          ondismiss: () => {
            setBusyKind(null);
          },
        },
      };

      if (kind === 'credit_pack') {
        options.order_id = orderData.order_id;
        options.amount = orderData.amount;
        options.currency = orderData.currency;
      } else {
        options.subscription_id = orderData.subscription_id;
      }

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', () => {
        setCheckoutNotice({
          tone: 'danger',
          title: 'Payment failed',
          message: 'No credits were added. You can try again with a different payment method.',
        });
        setBusyKind(null);
      });
      rzp.open();
    } catch (err) {
      setCheckoutNotice({
        tone: 'danger',
        title: 'Checkout unavailable',
        message: err.message || 'Could not start checkout right now.',
      });
      setBusyKind(null);
    }
  };

  const monthly = plans?.monthly;
  const pack = plans?.credit_pack;
  const monthlyPriceLabel = monthly?.available ? formatCurrencyAmount(monthly.amount, monthly.currency) : null;
  const packPriceLabel = pack?.available ? formatCurrencyAmount(pack.amount, pack.currency) : null;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pricing</h1>
          <p className="page-subtitle">
            One credit equals one successfully completed background removal job. Reserved credits are released if processing fails.
          </p>
        </div>
      </div>

      {!isConfigured && (
        <div style={{ marginBottom: 18 }}>
          <StateNotice
            tone="warn"
            title="Live billing configuration pending"
            message="Connect Supabase and Razorpay server secrets to load configured prices and enable checkout."
          />
        </div>
      )}

      {loadError && (
        <div style={{ marginBottom: 18 }}>
          <StateNotice tone="danger" title="Could not load Razorpay pricing" message={loadError} />
        </div>
      )}

      {checkoutNotice && (
        <div style={{ marginBottom: 18 }}>
          <StateNotice tone={checkoutNotice.tone} title={checkoutNotice.title} message={checkoutNotice.message} />
        </div>
      )}

      {plans?.mode === 'test' && (
        <div style={{ marginBottom: 18 }}>
          <StateNotice
            tone="warn"
            title="Razorpay test mode"
            message="Payments are currently configured in Razorpay test mode. Do not use live cards until the owner switches to live credentials."
          />
        </div>
      )}

      <div className="pricing-grid">
        {/* Free Tier */}
        <article className="pricing-card">
          <div>
            <h2 style={{ fontSize: '1.2rem' }}>Free</h2>
            <p className="muted" style={{ fontSize: '0.875rem', marginTop: 4 }}>
              Included with a verified account.
            </p>
          </div>
          <div className="pricing-price">
            No charge
          </div>
          <ul className="pricing-features">
            <li><Check size={16} aria-hidden="true" /><span>2 successful removals per UTC day</span></li>
            <li><Check size={16} aria-hidden="true" /><span>10 successful removals per UTC calendar month</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Transparent PNG and supported WebP downloads</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Up to 20 MB and 10 megapixels per image</span></li>
          </ul>
          <Link to={user ? '/app' : '/signup'} className="btn btn-secondary btn-full">
            {user ? 'Open image tool' : 'Start removing backgrounds'}
          </Link>
        </article>

        {/* Monthly Subscription */}
        <article className="pricing-card featured">
          <div>
            <h2 style={{ fontSize: '1.2rem' }}>{monthly?.name || 'Monthly Plan'}</h2>
            <p className="muted" style={{ fontSize: '0.875rem', marginTop: 4 }}>
              Recurring monthly subscription via Razorpay.
            </p>
          </div>

          {loading ? (
            <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Loader2 size={16} className="spin" aria-hidden="true" />
              Loading configured price...
            </div>
          ) : monthlyPriceLabel ? (
            <div className="pricing-price">
              {monthlyPriceLabel}{' '}
              <span className="pricing-period">/ month</span>
            </div>
          ) : (
            <div className="muted" style={{ fontWeight: 500, fontSize: '0.95rem' }}>
              Currently unavailable
            </div>
          )}

          <ul className="pricing-features">
            <li><Check size={16} aria-hidden="true" /><span>100 processing credits per paid billing cycle</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Refreshes on verified monthly payment</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Unused cycle credits do not roll over</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Cancel at period end from your Account page</span></li>
          </ul>

          {monthlyPriceLabel ? (
            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={Boolean(busyKind)}
              onClick={() => handleCheckout('subscription')}
            >
              {busyKind === 'subscription' ? 'Starting checkout...' : 'Subscribe'}
            </button>
          ) : (
            <StateNotice
              tone="neutral"
              message="Checkout is unavailable until the owner configures a live or test Razorpay subscription plan ID."
            />
          )}
        </article>

        {/* Credit Pack */}
        <article className="pricing-card">
          <div>
            <h2 style={{ fontSize: '1.2rem' }}>{pack?.name || '20-Credit Pack'}</h2>
            <p className="muted" style={{ fontSize: '0.875rem', marginTop: 4 }}>
              One-time purchase via Razorpay.
            </p>
          </div>

          {loading ? (
            <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Loader2 size={16} className="spin" aria-hidden="true" />
              Loading configured price...
            </div>
          ) : packPriceLabel ? (
            <div className="pricing-price">
              {packPriceLabel}{' '}
              <span className="pricing-period">one-time</span>
            </div>
          ) : (
            <div className="muted" style={{ fontWeight: 500, fontSize: '0.95rem' }}>
              Currently unavailable
            </div>
          )}

          <ul className="pricing-features">
            <li><Check size={16} aria-hidden="true" /><span>20 processing credits per successful payment</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Credits remain available until used or account deletion</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Applied only after verified Razorpay webhook</span></li>
            <li><Check size={16} aria-hidden="true" /><span>Same 20 MB / 10 MP limits and private storage</span></li>
          </ul>

          {packPriceLabel ? (
            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={Boolean(busyKind)}
              onClick={() => handleCheckout('credit_pack')}
            >
              {busyKind === 'credit_pack' ? 'Starting checkout...' : 'Buy 20 credits'}
            </button>
          ) : (
            <StateNotice
              tone="neutral"
              message="Checkout is unavailable until the owner configures credit pack amount and currency on the server."
            />
          )}
        </article>
      </div>

      <p className="muted" style={{ marginTop: 20, fontSize: '0.875rem' }}>
        Business API access is planned for Phase 2 and is not included in this release.
      </p>
    </>
  );
}
