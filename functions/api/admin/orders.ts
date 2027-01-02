import { sha256Hex, timingSafeEqualStr } from '../_lib/crypto';
import {
  ADMIN_COOKIE,
  buildCookie,
  checkRateLimit,
  getClientIp,
  json,
  verifyAdmin,
} from '../_lib/db';
import { sendReceiptEmail } from '../_lib/email';
import type { Env } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await verifyAdmin(env, request))) {
    return json({ error: 'Admin authentication required' }, 401);
  }

  const [ordersRes, usersRes, plansRes] = await Promise.all([
    env.DB.prepare(
      `SELECT o.id, o.order_ref, o.plan_id, o.service_title, o.amount_inr, o.payment_method, o.status, o.utr, o.buyer_note, o.created_at, o.paid_at, o.verified_by,
              u.name AS buyer_name, u.email AS buyer_email, u.phone AS buyer_phone
       FROM orders o JOIN users u ON u.id = o.user_id
       ORDER BY CASE WHEN o.status = 'pending_review' THEN 0 ELSE 1 END, o.created_at DESC
       LIMIT 100`
    ).all(),
    env.DB.prepare(
      'SELECT id, name, email, phone, newsletter, role, created_at FROM users ORDER BY created_at DESC LIMIT 100'
    ).all(),
    env.DB.prepare(
      'SELECT id, code, title, price_inr, billing_label, availability, active FROM plans ORDER BY sort_order ASC'
    ).all(),
  ]);

  const users = usersRes.results || [];
  const orders = ordersRes.results || [];
  const plans = plansRes.results || [];
  return json({
    orders,
    users,
    plans,
    stats: {
      totalUsers: users.length,
      subscribers: users.filter((u) => (u as { newsletter?: number }).newsletter === 1).length,
      pendingCount: orders.filter((o) => (o as { status?: string }).status === 'pending_review').length,
      paidCount: orders.filter((o) => (o as { status?: string }).status === 'paid').length,
      paidRevenue: orders
        .filter((o) => (o as { status?: string }).status === 'paid')
        .reduce((s, o) => s + Number((o as { amount_inr?: number }).amount_inr || 0), 0),
    },
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  let body: { action?: 'login' | 'logout' | 'approve' | 'reject'; adminKey?: string; orderId?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  if (body.action === 'login') {
    const allowed = await checkRateLimit(env, `admin-login:${getClientIp(request)}`, 8, 600);
    if (!allowed) return json({ error: 'Too many admin login attempts. Wait 10 minutes.' }, 429);
    const provided = String(body.adminKey || '');
    if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 16 || !timingSafeEqualStr(provided, env.ADMIN_KEY)) {
      return json({ error: 'Invalid admin key' }, 401);
    }
    const token = await sha256Hex(`sw-admin:${env.ADMIN_KEY}`);
    const cookie = buildCookie(ADMIN_COOKIE, token, 60 * 60 * 12, request);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  }

  if (body.action === 'logout') {
    return json({ ok: true }, 200, { 'Set-Cookie': buildCookie(ADMIN_COOKIE, '', 0, request) });
  }

  if (!(await verifyAdmin(env, request))) {
    return json({ error: 'Admin authentication required' }, 401);
  }

  if (!body.orderId || (body.action !== 'approve' && body.action !== 'reject')) {
    return json({ error: 'Invalid action or orderId' }, 400);
  }

  const order = await env.DB.prepare(
    `SELECT o.id, o.order_ref, o.service_title, o.amount_inr, o.status, o.utr, o.download_token,
            u.name, u.email
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`
  )
    .bind(body.orderId)
    .first<{
      id: string; order_ref: string; service_title: string; amount_inr: number;
      status: string; utr: string | null; download_token: string; name: string; email: string;
    }>();

  if (!order) return json({ error: 'Order not found' }, 404);

  if (body.action === 'approve') {
    const now = Math.floor(Date.now() / 1000);
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'paid', paid_at = ?, verified_by = 'admin' WHERE id = ? AND status = 'pending_review'"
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
      return json({ ok: true, status: 'paid' });
    }
    return json({ ok: true, status: order.status, alreadyProcessed: true });
  }

  await env.DB.prepare("UPDATE orders SET status = 'rejected', verified_by = 'admin' WHERE id = ?")
    .bind(order.id)
    .run();
  return json({ ok: true, status: 'rejected' });
};
