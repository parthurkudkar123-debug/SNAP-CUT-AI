import { handlePreflight, jsonResponse } from '../_shared/cors.ts';
import { logSafe } from '../_shared/errors.ts';
import { getRazorpayCatalogConfig, getRazorpayCredentials, razorpayFetch } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse(req, { error_code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  try {
    const catalog = getRazorpayCatalogConfig();
    let creds = null;
    try {
      creds = getRazorpayCredentials();
    } catch {
      creds = null;
    }

    // Monthly subscription: load actual price/currency from Razorpay Plans API. Never invent prices.
    let monthly: Record<string, unknown> = {
      available: false,
      credits: 100,
      name: catalog.monthlyPlanName,
      interval: 'month',
      reason: 'not_configured',
    };

    if (creds && catalog.monthlyPlanId) {
      try {
        const plan = await razorpayFetch(creds, `/plans/${encodeURIComponent(catalog.monthlyPlanId)}`);
        if (plan?.item?.amount && plan?.item?.currency) {
          monthly = {
            available: true,
            plan_id: plan.id,
            name: plan.item.name || catalog.monthlyPlanName,
            amount: Number(plan.item.amount),
            currency: String(plan.item.currency).toUpperCase(),
            period: plan.period || 'monthly',
            interval: plan.interval || 1,
            credits: 100,
          };
        }
      } catch {
        logSafe('warn', 'razorpay_plan_fetch_failed');
        monthly = {
          available: false,
          credits: 100,
          name: catalog.monthlyPlanName,
          interval: 'month',
          reason: 'fetch_failed',
        };
      }
    }

    // Credit pack: only available when server credentials, amount, and currency are explicitly configured.
    let creditPack: Record<string, unknown> = {
      available: false,
      credits: 20,
      name: catalog.creditPackName,
      reason: 'not_configured',
    };

    if (creds && catalog.creditPackAmount && catalog.creditPackCurrency) {
      creditPack = {
        available: true,
        name: catalog.creditPackName,
        amount: catalog.creditPackAmount,
        currency: catalog.creditPackCurrency,
        credits: 20,
      };
    }

    return jsonResponse(req, {
      mode: creds ? creds.mode : null,
      razorpay_configured: Boolean(creds),
      free: {
        daily_limit: 2,
        monthly_limit: 10,
      },
      monthly,
      credit_pack: creditPack,
    });
  } catch (err) {
    logSafe('error', 'billing_plans_error', {
      code: err instanceof Error ? err.message : 'INTERNAL_ERROR',
    });
    return jsonResponse(req, {
      mode: null,
      razorpay_configured: false,
      free: { daily_limit: 2, monthly_limit: 10 },
      monthly: { available: false, credits: 100, name: 'Monthly Plan', reason: 'unavailable' },
      credit_pack: { available: false, credits: 20, name: '20-Credit Pack', reason: 'unavailable' },
    });
  }
});
