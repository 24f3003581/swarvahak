import { hmacSha256Hex, timingSafeEqualStr } from '../_lib/crypto';
import { json } from '../_lib/db';
import { sendAdminAlertEmail, sendReceiptEmail } from '../_lib/email';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  if (!env.UPI_WEBHOOK_SECRET || env.UPI_WEBHOOK_SECRET.length < 16) {
    return json({ error: 'UPI webhook secret not configured' }, 503);
  }
  const rawBody = await request.text();
  const sig = request.headers.get('X-Upi-Signature') || '';
  const expected = await hmacSha256Hex(env.UPI_WEBHOOK_SECRET, rawBody);
  if (!sig || !timingSafeEqualStr(expected, sig)) {
    return json({ error: 'Invalid webhook signature' }, 403);
  }

  let body: { utr?: string; amount?: number | string; text?: string };
  try { body = JSON.parse(rawBody); } catch { return json({ error: 'Invalid JSON' }, 400); }

  let utr = String(body.utr || '').replace(/\s+/g, '');
  let amountInr = Math.round(Number(body.amount));
  if ((!utr || !Number.isFinite(amountInr) || amountInr <= 0) && body.text) {
    const txt = String(body.text);
    if (!/credited|received|paid you/i.test(txt)) return json({ ignored: true });
    const utrMatch = txt.match(/\b(\d{12})\b/);
    const amtMatch = txt.match(/(?:rs\.?|inr|₹)\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
    if (!utr && utrMatch) utr = utrMatch[1];
    if ((!Number.isFinite(amountInr) || amountInr <= 0) && amtMatch) amountInr = Math.round(Number(amtMatch[1]));
  }
  if (!/^\d{12}$/.test(utr) || !Number.isFinite(amountInr) || amountInr <= 0) {
    return json({ error: 'Could not extract valid 12-digit UTR and INR amount.' }, 400);
  }

  const order = await env.DB.prepare(
    `SELECT o.id, o.order_ref, o.service_title, o.amount_inr, o.status, o.download_token, u.name, u.email
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.utr = ? AND o.amount_inr = ?`
  )
    .bind(utr, amountInr)
    .first<{ id: string; order_ref: string; service_title: string; amount_inr: number; status: string; download_token: string; name: string; email: string }>();

  if (!order) return json({ matched: false });
  if (order.status === 'paid') return json({ matched: true, alreadyPaid: true, orderRef: order.order_ref });
  if (order.status !== 'pending_review') return json({ matched: false }, 409);

  const now = Math.floor(Date.now() / 1000);
  const res = await env.DB.prepare(
    "UPDATE orders SET status = 'paid', paid_at = ?, verified_by = 'upi_bank_webhook' WHERE id = ? AND status = 'pending_review' AND amount_inr = ?"
  )
    .bind(now, order.id, amountInr)
    .run();

  if ((res.meta?.changes || 0) === 1) {
    const receiptUrl = `${new URL(request.url).origin}/api/orders/${encodeURIComponent(order.id)}/receipt?t=${encodeURIComponent(order.download_token)}`;
    waitUntil(
      Promise.all([
        sendReceiptEmail(env, { to: order.email, name: order.name, orderRef: order.order_ref, service: order.service_title, amountInr: order.amount_inr, paymentRef: `UPI-${utr}`, receiptUrl }),
        sendAdminAlertEmail(env, `₹0-Fee UPI Auto-Verified: ${order.order_ref} (₹${order.amount_inr})`, [`Buyer: ${order.name} (${order.email})`, `UTR: ${utr}`]),
      ])
    );
  }
  return json({ matched: true, verified: true, orderRef: order.order_ref });
};
