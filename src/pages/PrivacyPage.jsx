import { StateNotice } from '../components/StateNotice';

export function PrivacyPage() {
  return (
    <div className="prose">
      <div className="page-header">
        <div>
          <h1 className="page-title">Privacy policy</h1>
          <p className="page-subtitle">
            Plain-language overview of how SnapCut AI handles account data, uploaded images, and payments.
          </p>
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <StateNotice
          tone="warn"
          title="Draft for owner review before public launch"
          message="The site owner must review this page and add verified business contact details and applicable legal disclosures before accepting public users."
        />
      </div>

      <h2>1. Data we process</h2>
      <ul>
        <li>Account email address and authentication records managed by Supabase Auth.</li>
        <li>Job metadata stored in PostgreSQL (status, format, dimensions, safe error codes, timestamps, and credit accounting). Image bytes and permanent image URLs are not stored in our database.</li>
        <li>Subscription status and payment event IDs for billing reconciliation.</li>
        <li>Uploaded source images and processed transparent results stored temporarily as private assets.</li>
      </ul>

      <h2>2. Service providers involved</h2>
      <ul>
        <li><strong>Supabase:</strong> Authentication, PostgreSQL database with Row Level Security, and server-side Edge Functions.</li>
        <li><strong>Cloudinary:</strong> Temporary private storage for uploaded source images and processed results, accessed only with short-lived signed URLs.</li>
        <li><strong>n8n Cloud:</strong> Workflow orchestration for background removal and hourly expired-asset cleanup, configured to minimize execution-data retention.</li>
        <li><strong>Leonardo.Ai:</strong> Background removal processing using the <code className="mono">remove-bg</code> API with ephemeral result handling (<code className="mono">ephemeral: true</code>).</li>
        <li><strong>Razorpay:</strong> Payment processing for one-time credit packs and recurring monthly subscriptions.</li>
        <li><strong>Google Fonts:</strong> Font stylesheet requests (<code className="mono">fonts.googleapis.com</code> and <code className="mono">fonts.gstatic.com</code>) used to load the Inter interface typeface.</li>
      </ul>

      <h2>3. Image retention and deletion</h2>
      <ul>
        <li>Source images are deleted from Cloudinary immediately after processing succeeds or fails.</li>
        <li>Processed results remain available privately for preview and download for no more than 24 hours, then are deleted.</li>
        <li>An hourly cleanup workflow removes expired results and any orphaned source assets.</li>
        <li>Uploaded images are never used for advertising, analytics, or marketing examples without explicit user consent.</li>
      </ul>

      <h2>4. Logging and privacy practices</h2>
      <p>
        Server-side logs avoid recording image bytes, signed image URLs, API keys, payment card details, and full provider response bodies.
      </p>

      <h2>5. Deleting your data and account</h2>
      <p>
        Signed-in users can delete individual job records from the History page. Users can also permanently delete their account from the Account page, which attempts to cancel any active Razorpay subscription, deletes remaining private Cloudinary assets, and removes their Supabase Auth user and associated database rows.
      </p>
    </div>
  );
}
