import { hmacSha256Hex, timingSafeEqualStr } from '../_lib/crypto';
import { sendReceiptEmail } from '../_lib/email';
import type { Env } from '../_lib/types';

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function htmlPage(title: string, message: string, ok: boolean): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${esc(title)} — SwarVahak</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070a0f;color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px}.box{max-width:440px;width:100%;background:#0f1622;border:1px solid ${ok ? '#10b98166' : '#ef444466'};border-radius:18px;padding:28px;text-align:center}h1{font-size:20px;margin:0 0 10px;color:${ok ? '#34d399' : '#f87171'}}p{font-size:13px;line-height:1.6;color:#94a3b8;margin:0 0 20px}a{display:inline-block;background:#38bdf8;color:#050a11;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:999px;font-size:13px}</style></head><body><div class="box"><h1>${esc(title)}</h1><p>${esc(message)}</p><a href="/admin">Open Admin Console</a></div></body></html>`;
  return new Response(html, {
    status: ok ? 200 : 403,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  const sig = url.searchParams.get('sig') || '';
  if (!env.ADMIN_KEY || !id || !sig) return htmlPage('Invalid Link', 'Missing approval signature.', false);
  const expected = await hmacSha256Hex(env.ADMIN_KEY, `quick-approve:${id}`);
  if (!timingSafeEqualStr(expected, sig)) return htmlPage('Invalid Signature', 'This approval link is invalid.', false);

  const order = await env.DB.prepare(
    `SELECT o.order_ref, o.service_title, o.amount_inr, o.utr, o.status, u.name, u.email
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`
  )
    .bind(id)
    .first<{ order_ref: string; service_title: string; amount_inr: number; utr: string | null; status: string; name: string; email: string }>();

  if (!order) return htmlPage('Not Found', 'Order not found.', false);
  if (order.status === 'paid') return htmlPage('Already Verified', `Order ${order.order_ref} (₹${order.amount_inr}) is already verified for ${order.name}.`, true);

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Approve ${esc(order.order_ref)} — SwarVahak</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070a0f;color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:20px}.box{max-width:440px;width:100%;background:#0f1622;border:1px solid #ffffff22;border-radius:18px;padding:28px}h1{font-size:20px;margin:0 0 8px}p{font-size:13px;color:#94a3b8;line-height:1.5}.meta{background:#070a0f;border:1px solid #ffffff1a;border-radius:12px;padding:14px;font-size:13px;margin:16px 0;line-height:1.7}button{width:100%;border:none;border-radius:12px;background:#10b981;color:#050a11;font-size:14px;font-weight:700;padding:13px;cursor:pointer}</style></head><body><div class="box"><h1>Verify UPI Payment?</h1><p>Confirm this transfer arrived in your bank before marking paid.</p><div class="meta"><div><strong>Order:</strong> ${esc(order.order_ref)}</div><div><strong>Buyer:</strong> ${esc(order.name)} (${esc(order.email)})</div><div><strong>Plan:</strong> ${esc(order.service_title)}</div><div><strong>Amount:</strong> ₹${order.amount_inr}</div><div><strong>12-Digit UTR:</strong> ${esc(order.utr || '—')}</div></div><form method="POST"><input type="hidden" name="id" value="${esc(id)}"/><input type="hidden" name="sig" value="${esc(sig)}"/><button type="submit">Approve &amp; Mark Paid</button></form></div></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const form = await request.formData();
  const id = String(form.get('id') || '');
  const sig = String(form.get('sig') || '');
  if (!env.ADMIN_KEY || !id || !sig) return htmlPage('Invalid Request', 'Missing signature.', false);
  const expected = await hmacSha256Hex(env.ADMIN_KEY, `quick-approve:${id}`);
  if (!timingSafeEqualStr(expected, sig)) return htmlPage('Invalid Signature', 'Signature check failed.', false);

  const order = await env.DB.prepare(
    `SELECT o.id, o.order_ref, o.service_title, o.amount_inr, o.status, o.utr, o.download_token, u.name, u.email
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`
  )
    .bind(id)
    .first<{ id: string; order_ref: string; service_title: string; amount_inr: number; status: string; utr: string | null; download_token: string; name: string; email: string }>();

  if (!order) return htmlPage('Not Found', 'Order not found.', false);
  const now = Math.floor(Date.now() / 1000);
  const res = await env.DB.prepare(
    "UPDATE orders SET status = 'paid', paid_at = ?, verified_by = 'email_1tap' WHERE id = ? AND status = 'pending_review'"
  )
    .bind(now, order.id)
    .run();

  if ((res.meta?.changes || 0) === 1) {
    const receiptUrl = `${new URL(request.url).origin}/api/orders/${encodeURIComponent(order.id)}/receipt?t=${encodeURIComponent(order.download_token)}`;
    waitUntil(
      sendReceiptEmail(env, {
        to: order.email,
        name: order.name,
        orderRef: order.order_ref,
        service: order.service_title,
        amountInr: order.amount_inr,
        paymentRef: order.utr || 'UPI-VERIFIED',
        receiptUrl,
      })
    );
  }
  return htmlPage('Payment Approved!', `Order ${order.order_ref} (₹${order.amount_inr}) is verified for ${order.name}.`, true);
};
