# Manual Launch Verification Checklist

Do not treat SnapCut AI as launched or production-ready until every item below has been manually verified by the owner.

## Domain, branding, and legal
- [ ] Custom domain connected with working HTTPS certificate.
- [ ] Favicon (`/favicon.svg`) verified in browser tab and bookmarks.
- [ ] Zero builder branding, watermarks, or "Made with AI" labels visible.
- [ ] Privacy Policy (`/privacy`) and Terms (`/terms`) reviewed and approved for actual business name, contact details, jurisdiction, and providers.
- [ ] "Draft for owner review" notices removed only after legal review is complete.

## Environment and secrets
- [ ] Only public values (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, optional `VITE_RAZORPAY_KEY_ID`, `VITE_APP_URL`) exist in the static host build environment.
- [ ] Zero secret keys (`service_role`, Cloudinary secret, Leonardo API key, Razorpay key secret, webhook secrets, n8n secrets) exist in `VITE_*` variables or the compiled `dist/` bundle.
- [ ] `ALLOWED_ORIGINS` is set to the exact production origin(s).

## Authentication and RLS isolation
- [ ] Unauthenticated visitor can view `/` and `/pricing` but cannot access `/app`, `/app/history`, or `/app/account`.
- [ ] Unverified email account cannot submit background removal jobs.
- [ ] Sign-up, email confirmation, sign-in, password reset, and sign-out all work end to end.
- [ ] User A cannot read User B's `profiles`, `jobs`, `usage_ledger`, or `subscriptions` rows via direct Supabase client queries.
- [ ] Authenticated users cannot read `razorpay_events` or mutate any table directly.
- [ ] Authenticated users cannot access `source_public_id` or `result_public_id` columns via direct select.

## Image validation and limits
- [ ] Valid static PNG, JPEG, and WebP images <= 20 MB and <= 10 MP are accepted.
- [ ] SVG files are rejected with a clear error message.
- [ ] GIF, APNG, and animated WebP files are rejected.
- [ ] Corrupted/malformed files renamed to `.png` are rejected server-side.
- [ ] Files > 20 MB are rejected both in browser and server-side.
- [ ] Images > 10,000,000 pixels are rejected both in browser and server-side.

## Quotas and concurrency
- [ ] Free user gets 2 successful removals per UTC day and 10 per UTC calendar month.
- [ ] Firing concurrent job creation requests with only 1 credit left allows exactly 1 job and returns `QUOTA_EXHAUSTED` for the rest.
- [ ] Failed jobs release the reserved credit immediately.
- [ ] Completed jobs consume the reserved credit exactly once.

## Processing and private storage lifecycle
- [ ] Both n8n Cloud workflows (`process-image` and `cleanup-expired`) imported, credentials bound, execution-data retention disabled, and activated.
- [ ] Production webhook URL configured in `N8N_PROCESS_WEBHOOK_URL`.
- [ ] Successful processing displays transparent PNG on checkerboard and allows PNG and transparency-preserving WebP downloads (no JPEG option).
- [ ] Source image is deleted from Cloudinary immediately after success AND after failure.
- [ ] Simulated Leonardo failure (timeout, rate limit, moderation, empty result) shows safe copy and exposes no provider error bodies or secrets.
- [ ] Expired result (> 24 hours) is deleted by `cleanup-expired` and shows the expired state with no download action.
- [ ] Download filenames are sanitized.

## Razorpay billing and webhooks
- [ ] Real live plans and credit pack configured in Razorpay and Supabase secrets.
- [ ] `/pricing` renders real prices and currency (no hardcoded sample prices).
- [ ] Client redirect/callback alone does NOT grant credits (`verify-checkout` returns `pending_webhook`).
- [ ] Duplicate Razorpay webhook delivery returns 200 and does NOT double-credit.
- [ ] Invalid `X-Razorpay-Signature` is rejected with 401.
- [ ] Failed payment shows clear failure state and leaves balance unchanged.
- [ ] Monthly subscription renewal (`subscription.charged`) refreshes to 100 credits without rolling over old unused credits.
- [ ] Subscription cancellation works and sets `cancel_at_period_end`.

## Data deletion
- [ ] Deleting a job from `/app/history` removes metadata and any remaining Cloudinary asset.
- [ ] Account deletion from `/app/account` cancels any active subscription, removes remaining Cloudinary assets, deletes the Supabase Auth user, and cascades DB records.

## Accessibility and responsiveness
- [ ] Tested at 360px mobile width and desktop widths with zero horizontal overflow.
- [ ] Keyboard navigation works across header, dropzone, before/after toggle, dialogs, and forms with visible focus indicators.
- [ ] Status is communicated with text and icon, not color alone.
- [ ] Reduced-motion preference disables transitions cleanly.
