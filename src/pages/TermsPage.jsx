import { StateNotice } from '../components/StateNotice';

export function TermsPage() {
  return (
    <div className="prose">
      <div className="page-header">
        <div>
          <h1 className="page-title">Terms and conditions</h1>
          <p className="page-subtitle">
            Usage rules, credit accounting, and billing terms for SnapCut AI.
          </p>
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <StateNotice
          tone="warn"
          title="Draft for owner review before public launch"
          message="The site owner must review and approve these terms, including refund policy, governing law, and support contact details, before launching publicly."
        />
      </div>

      <h2>1. Service scope</h2>
      <p>
        SnapCut AI provides single-image background removal for static PNG, JPEG, and WebP files up to 20 MB and 10 megapixels. SVG files, animated images, malformed files, bulk processing, and Business API access are not supported in this release.
      </p>

      <h2>2. Account requirements</h2>
      <p>
        You must create an account and verify your email address before submitting background removal jobs. You are responsible for keeping your credentials secure and for only uploading images you have the right to process.
      </p>

      <h2>3. Free usage and credits</h2>
      <ul>
        <li><strong>Free allowance:</strong> 2 successful removals per UTC day and 10 successful removals per UTC calendar month.</li>
        <li><strong>Monthly subscription:</strong> 100 processing credits per paid billing cycle. Credits refresh after a verified paid billing event and do not roll over to the next cycle.</li>
        <li><strong>Credit packs:</strong> 20 processing credits per successful one-time payment. Purchased credits remain available until used or until your account is deleted.</li>
        <li>One credit is reserved when processing begins, consumed when a job completes successfully, and released if processing fails.</li>
      </ul>

      <h2>4. Payments and Razorpay checkout</h2>
      <p>
        Paid plans and credit packs are processed by Razorpay. A browser redirect or checkout screen is not treated as final proof of payment; credits and subscription statuses update only after a verified server-side Razorpay webhook event.
      </p>

      <h2>5. Result availability</h2>
      <p>
        Processed results are stored privately for up to 24 hours and then deleted automatically. Download your result before the expiry time shown in the tool and job history.
      </p>

      <h2>6. Acceptable use and content checks</h2>
      <p>
        Do not upload unlawful content or attempt to bypass upload limits, quotas, or access controls. Processing requests may be rejected by automated content safety checks, in which case the reserved credit is released.
      </p>

      <h2>7. Cancellation and account deletion</h2>
      <p>
        You may schedule cancellation of a monthly subscription at period end from the Account page. You may permanently delete your account from the Account page, which removes your remaining private images, job metadata, and unused credits.
      </p>
    </div>
  );
}
