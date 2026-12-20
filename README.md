# SnapCut AI

Single-purpose web app for removing image backgrounds. Users sign in with a verified account, upload one PNG, JPEG, or WebP image, remove its background, preview the transparent result on a checkerboard, and download it.

> **Status notice:** Integrations (Supabase, Cloudinary, Leonardo.Ai, n8n Cloud, Razorpay), custom domain, and legal review require owner configuration and verification before public launch. See [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md).

## Architecture

- **Frontend:** React (JavaScript), Vite static build (`dist/`), React Router v6, Lucide icons.
- **Auth and Database:** Supabase Auth and PostgreSQL with Row Level Security and atomic advisory-lock RPCs.
- **Server-Side Functions:** Supabase Edge Functions (Deno) for credential protection, upload signing, server-side image validation, quota enforcement, n8n orchestration, Razorpay Checkout/webhooks, and cleanup.
- **Orchestration:** n8n Cloud (`process-image` and hourly `cleanup-expired` workflows).
- **Background Removal:** Leonardo.Ai REST API v2 `generationssync` (`model: "remove-bg"`, `ephemeral: true`, RGBA PNG).
- **Private Temporary Storage:** Cloudinary private assets with short-lived signed URLs. Source images deleted immediately after completion or failure; results retained up to 24 hours.
- **Payments:** Razorpay Orders (20-credit pack) and Subscriptions (100 credits/billing cycle). Business API access is out of scope (Phase 2).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in only the **public** frontend variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_RAZORPAY_KEY_ID` (optional)
   - `VITE_APP_URL`
3. Start the Vite dev server:
   ```bash
   npm run dev
   ```
4. Build the static production bundle into `dist/`:
   ```bash
   npm run build
   ```

## Supabase Setup

1. Create a Supabase project and enable Email Auth with **Confirm email** enabled.
2. Link the project and push migrations:
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
3. Configure Auth redirect URLs to include `/login`, `/reset-password`, and `/app` for local and production origins.
4. Set all server-side secrets listed in `.env.example` via `supabase secrets set`.
5. Deploy all Edge Functions:
   ```bash
   supabase functions deploy create-job start-processing n8n-callback job-asset-url billing-plans create-checkout verify-checkout razorpay-webhook cancel-subscription delete-job delete-account cleanup-expired
   ```

## Cloudinary Setup

1. Create a Cloudinary account and note your Cloud Name, API Key, and API Secret.
2. Use a dedicated private folder (default `snapcut-private`). All uploads use `type: "private"`, restricted signed parameters, and `overwrite: 0`.
3. Never expose `CLOUDINARY_API_SECRET` to the frontend.

## Leonardo.Ai Setup

1. Obtain a Leonardo.Ai API key with access to `POST https://cloud.leonardo.ai/api/rest/v2/generationssync`.
2. Store the API key exclusively inside n8n Cloud Header Auth credentials. See [docs/N8N_SETUP.md](docs/N8N_SETUP.md).

## n8n Cloud Setup

Follow [docs/N8N_SETUP.md](docs/N8N_SETUP.md) to import `n8n/process-image.json` and `n8n/cleanup-expired.json`, configure credentials, disable execution data retention, and activate production webhooks.

## Razorpay Setup

Follow [docs/RAZORPAY_SETUP.md](docs/RAZORPAY_SETUP.md) to configure test and live mode products, server secrets, and the raw-body webhook endpoint.

## Static Hosting Deployment (`dist/`)

### Cloudflare Pages
- Build command: `npm run build`
- Build output directory: `dist`
- SPA routing fallback is included via `public/_redirects`.
- Security headers are included via `public/_headers`.

### Netlify
- `netlify.toml` configures build command `npm run build`, publish directory `dist`, SPA fallback redirect `/* -> /index.html (200)`, and security headers.

Set only public `VITE_*` variables in your static host environment settings.
