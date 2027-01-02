import { getSessionUser, getUpiConfig, json } from '../_lib/db';
import { isEmailConfigured } from '../_lib/email';
import type { Env } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  const upi = getUpiConfig(env);
  const razorpayEnabled = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

  return json({
    upiManualEnabled: true,
    upiConfigured: Boolean(upi.upiId),
    upiAutoVerifyEnabled: Boolean(env.UPI_WEBHOOK_SECRET),
    razorpayEnabled,
    emailEnabled: isEmailConfigured(env),
    // Strictly private until the user signs in (zero anonymous scraping)
    upiId: user ? upi.upiId : null,
    payeeName: user ? upi.payeeName : null,
    whatsapp: user ? upi.whatsapp : null,
  });
};
