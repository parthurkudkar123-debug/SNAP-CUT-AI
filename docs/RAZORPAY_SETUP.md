# Razorpay Setup Guide (Test and Live Modes)

SnapCut AI never hardcodes sample prices or accepts amounts, currencies, or plan IDs from the browser. Prices displayed on `/pricing` are loaded dynamically from your trusted Razorpay server configuration via the `billing-plans` Edge Function.

If a plan or pack is not configured, checkout stays unavailable and fails closed.

## Products to create in Razorpay Dashboard

### 1. Monthly subscription (100 credits per paid billing cycle)
- Go to **Subscriptions -> Plans -> Create Plan**.
- Set Billing Frequency: **Every 1 Month**.
- Set your real price and currency.
- Copy the generated Plan ID (`plan_...`).
- Save it in Supabase secrets as `RAZORPAY_MONTHLY_PLAN_ID`.

### 2. One-time credit pack (20 credits per successful payment)
- Choose your real amount in the smallest currency unit (for example, paise for `INR` or cents for `USD`).
- Save it in Supabase secrets as:
  - `RAZORPAY_CREDIT_PACK_AMOUNT` (integer, smallest unit)
  - `RAZORPAY_CREDIT_PACK_CURRENCY` (3-letter ISO code, e.g. `INR` or `USD`)
  - `RAZORPAY_CREDIT_PACK_NAME` (optional display name)

## Keep Test Mode and Live Mode Strictly Separate

Use separate Supabase secrets (or separate Supabase projects for staging vs production) and separate Razorpay webhook secrets for test and live modes.

Set secrets with:
```bash
supabase secrets set \
  RAZORPAY_MODE="test" \
  RAZORPAY_KEY_ID="rzp_test_..." \
  RAZORPAY_KEY_SECRET="..." \
  RAZORPAY_WEBHOOK_SECRET="..." \
  RAZORPAY_MONTHLY_PLAN_ID="plan_..." \
  RAZORPAY_CREDIT_PACK_AMOUNT="49900" \
  RAZORPAY_CREDIT_PACK_CURRENCY="INR"
```
(Replace `49900` and `INR` with your actual owner-approved pricing.)

## Configure Webhook Endpoint

In Razorpay Dashboard -> **Settings -> Webhooks -> Add New Webhook**:

- **Webhook URL:** `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`
- **Secret:** exact value of `RAZORPAY_WEBHOOK_SECRET`
- **Active Events:**
  - `order.paid`
  - `payment.captured`
  - `subscription.authenticated`
  - `subscription.activated`
  - `subscription.charged`
  - `subscription.pending`
  - `subscription.halted`
  - `subscription.cancelled`
  - `subscription.completed`
  - `subscription.paused`
  - `subscription.resumed`

## Security rules enforced by the codebase

1. `verify-checkout` checks the Checkout callback signature on the server but **never** grants credits or activates paid status.
2. `razorpay-webhook` reads the **raw request body** and verifies `X-Razorpay-Signature` with HMAC-SHA256 before parsing JSON.
3. Duplicate webhook deliveries are deduplicated in `public.razorpay_events` using `event_id`.
4. Credit pack amounts and currencies are compared against trusted server configuration before granting 20 credits.
5. Subscription credits (100/cycle) are refreshed only on `subscription.charged` and never roll over unused credits from previous cycles.
