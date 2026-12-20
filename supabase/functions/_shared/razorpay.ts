export interface RazorpayCredentials {
  mode: 'test' | 'live';
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
}

export interface RazorpayCatalogConfig {
  monthlyPlanId: string | null;
  monthlyPlanName: string;
  creditPackAmount: number | null;
  creditPackCurrency: string | null;
  creditPackName: string;
}

export function getRazorpayCredentials(): RazorpayCredentials {
  const mode = Deno.env.get('RAZORPAY_MODE') === 'live' ? 'live' : 'test';
  const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim();
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim();
  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim();

  if (!keyId || !keySecret) {
    throw new Error('SERVICE_UNAVAILABLE');
  }

  return { mode, keyId, keySecret, webhookSecret };
}

export function getRazorpayCatalogConfig(): RazorpayCatalogConfig {
  const monthlyPlanId = Deno.env.get('RAZORPAY_MONTHLY_PLAN_ID')?.trim() || null;
  const monthlyPlanName = Deno.env.get('RAZORPAY_MONTHLY_PLAN_NAME')?.trim() || 'Monthly Plan';

  const rawPackAmount = Deno.env.get('RAZORPAY_CREDIT_PACK_AMOUNT')?.trim();
  const parsedAmount = rawPackAmount ? Number(rawPackAmount) : NaN;
  const creditPackAmount = Number.isInteger(parsedAmount) && parsedAmount > 0 ? parsedAmount : null;
  const creditPackCurrency = Deno.env.get('RAZORPAY_CREDIT_PACK_CURRENCY')?.trim().toUpperCase() || null;
  const creditPackName = Deno.env.get('RAZORPAY_CREDIT_PACK_NAME')?.trim() || '20-Credit Pack';

  return {
    monthlyPlanId,
    monthlyPlanName,
    creditPackAmount,
    creditPackCurrency: creditPackCurrency && /^[A-Z]{3}$/.test(creditPackCurrency) ? creditPackCurrency : null,
    creditPackName,
  };
}

export async function razorpayFetch(
  creds: RazorpayCredentials,
  path: string,
  options: { method?: string; body?: Record<string, unknown> } = {},
) {
  const auth = btoa(`${creds.keyId}:${creds.keySecret}`);
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error('RAZORPAY_API_ERROR');
  }
  return data;
}
