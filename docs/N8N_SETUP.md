# n8n Cloud Setup Guide for SnapCut AI

These workflows are **importable templates** only. They have **not** been installed or activated automatically in your n8n Cloud workspace.

## Prerequisites

- An active **n8n Cloud** workspace (do not self-host n8n for this architecture).
- Your Supabase Edge Functions deployed (`https://<project-ref>.supabase.co/functions/v1`).
- Your Leonardo.Ai API key with access to REST API v2 `remove-bg` (`generationssync`).
- Shared random secrets (at least 32 bytes each) generated for:
  - `N8N_WEBHOOK_SECRET`
  - `N8N_CALLBACK_SIGNING_SECRET`
  - `CLEANUP_SECRET`

## Step 1: Configure n8n Cloud environment variables

In n8n Cloud Settings -> Environments / Variables (or replace `$env.*` references inside a protected Credential/Set node if your plan restricts custom env variables), set:

- `N8N_CALLBACK_SIGNING_SECRET`: exact same value as the Supabase secret `N8N_CALLBACK_SIGNING_SECRET`.
- `SUPABASE_FUNCTIONS_BASE_URL`: `https://<project-ref>.supabase.co/functions/v1` (no trailing slash).

## Step 2: Create Header Auth credentials

Create three **Header Auth** credentials in n8n Cloud:

1. **SnapCut Webhook Secret**
   - Header Name: `X-SnapCut-Webhook-Secret`
   - Header Value: exact value of `N8N_WEBHOOK_SECRET`
2. **Leonardo.Ai Bearer Auth**
   - Header Name: `Authorization`
   - Header Value: `Bearer <YOUR_LEONARDO_API_KEY>`
3. **SnapCut Cleanup Secret**
   - Header Name: `X-SnapCut-Cleanup-Secret`
   - Header Value: exact value of `CLEANUP_SECRET`

## Step 3: Import and bind `process-image.json`

1. Import `n8n/process-image.json` into n8n Cloud.
2. Open **Webhook Trigger** and attach credential **SnapCut Webhook Secret**. Confirm Authentication is set to **Header Auth**.
3. Open **Call Leonardo remove-bg** and attach credential **Leonardo.Ai Bearer Auth**.
4. Verify workflow **Settings**:
   - Save failed production executions: **Do not save** (`none`)
   - Save successful production executions: **Do not save** (`none`)
   - Save manual executions: **Do not save**
   - Save execution progress: **Off**
   This prevents signed Cloudinary URLs and image metadata from being retained in n8n Cloud execution history.
5. Activate the workflow.
6. Copy the **Production URL** from the Webhook Trigger node (never the Test URL) and set it in Supabase secrets:
   ```bash
   supabase secrets set N8N_PROCESS_WEBHOOK_URL="https://<your-workspace>.app.n8n.cloud/webhook/snapcut-process-image"
   ```

## Step 4: Import and bind `cleanup-expired.json`

1. Import `n8n/cleanup-expired.json` into n8n Cloud.
2. Open **Invoke cleanup-expired Edge Function** and attach credential **SnapCut Cleanup Secret**.
3. Confirm the Schedule Trigger is set to run every **1 hour**.
4. Verify execution-data retention is set to **Do not save**.
5. Activate the workflow.

## Step 5: Protect the n8n editor

- Keep your n8n Cloud editor restricted to authorized owner accounts with MFA enabled.
- Do not share webhook URLs or workflow JSON exports containing live credentials.
- Confirm both `process-image` and `cleanup-expired` work end to end before launching.
