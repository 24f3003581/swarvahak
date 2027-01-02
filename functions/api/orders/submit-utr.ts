import { hmacSha256Hex } from '../_lib/crypto';
import { checkRateLimit, getSessionUser, json, listUserOrders } from '../_lib/db';
import { sendAdminAlertEmail } from '../_lib/email';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: 'Authentication required' }, 401);

  const allowed = await checkRateLimit(env, `utr:${user.id}`, 12, 600);
  if (!allowed) return json({ error: 'Too many UTR submissions. Please wait briefly.' }, 429);

  let body: { orderId?: string; utr?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const orderId = String(body.orderId || '');
  const utr = String(body.utr || '').replace(/\s+/g, '');
  if (!orderId) return json({ error: 'Missing order ID' }, 400);
  if (!/^\d{12}$/.test(utr)) {
    return json({ error: 'Please enter the exact 12-digit numeric UPI UTR / Ref ID.' }, 400);
  }

  const order = await env.DB.prepare(
    'SELECT id, order_ref, user_id, service_title, amount_inr, buyer_note, status FROM orders WHERE id = ? AND user_id = ?'
  )
    .bind(orderId, user.id)
    .first<{
      id: string;
      order_ref: string;
      user_id: string;
      service_title: string;
      amount_inr: number;
      buyer_note: string | null;
      status: string;
    }>();

  if (!order) return json({ error: 'Order not found' }, 404);
  if (order.status === 'paid') {
    const orders = await listUserOrders(env, user.id);
    return json({ ok: true, order: orders.find((o) => o.id === order.id), orders });
  }

  // Block UTR replay attacks globally across ALL accounts
  const dup = await env.DB.prepare('SELECT id FROM orders WHERE utr = ? AND id != ?')
    .bind(utr, order.id)
    .first();
  if (dup) {
    return json(
      { error: 'This UTR has already been submitted on another order. Please contact support.' },
      409
    );
  }

  // Never auto-approve unverified static QR submissions!
  await env.DB.prepare(
    "UPDATE orders SET utr = ?, status = 'pending_review' WHERE id = ? AND user_id = ?"
  )
    .bind(utr, order.id, user.id)
    .run();

  const origin = new URL(request.url).origin;
  const quickSig = env.ADMIN_KEY
    ? await hmacSha256Hex(env.ADMIN_KEY, `quick-approve:${order.id}`)
    : '';
  const quickLink = quickSig
    ? `${origin}/api/orders/quick-approve?id=${encodeURIComponent(order.id)}&sig=${encodeURIComponent(quickSig)}`
    : `${origin}/admin`;

  waitUntil(
    sendAdminAlertEmail(
      env,
      `Review Required: ${order.order_ref} (₹${order.amount_inr})`,
      [
        `Buyer: ${user.name} (${user.email})`,
        `Phone: ${user.phone || 'Not provided'}`,
        `Plan: ${order.service_title}`,
        `12-Digit UTR: ${utr}`,
        `Note: ${order.buyer_note || '—'}`,
        `Full Admin Console: ${origin}/admin`,
      ],
      quickSig
        ? { label: `1-Tap Approve ₹${order.amount_inr}`, url: quickLink }
        : undefined
    )
  );

  const orders = await listUserOrders(env, user.id);
  return json({ ok: true, order: orders.find((o) => o.id === order.id), orders });
};
