import { randomId, randomToken } from '../_lib/crypto';
import { checkRateLimit, generateOrderRef, getClientIp, getSessionUser, json, listUserOrders } from '../_lib/db';
import type { Env, PlanRow } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: 'Please sign up or log in before paying.' }, 401);

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(env, `order:${user.id}:${ip}`, 20, 600);
  if (!allowed) return json({ error: 'Too many order attempts. Please wait briefly.' }, 429);

  let body: { planId?: string; note?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const planId = String(body.planId || '').trim().slice(0, 64);
  if (!planId) return json({ error: 'Please choose a plan.' }, 400);

  // Authoritative price strictly from Cloudflare D1 (never trust client-submitted amount)
  const plan = await env.DB.prepare(
    'SELECT id, code, title, price_inr, billing_label, availability FROM plans WHERE id = ? AND active = 1'
  )
    .bind(planId)
    .first<Pick<PlanRow, 'id' | 'code' | 'title' | 'price_inr' | 'billing_label' | 'availability'>>();

  if (!plan) return json({ error: 'Selected plan is unavailable.' }, 404);

  const buyerNote = body.note ? String(body.note).trim().slice(0, 280) : null;
  const orderId = randomId('ord');
  const orderRef = generateOrderRef();
  const downloadToken = randomToken(24);
  const now = Math.floor(Date.now() / 1000);
  const itemsJson = JSON.stringify([
    {
      planId: plan.id,
      code: plan.code,
      title: plan.title,
      billingLabel: plan.billing_label,
      unitPrice: plan.price_inr,
      qty: 1,
    },
  ]);

  await env.DB.prepare(
    `INSERT INTO orders
     (id, order_ref, user_id, plan_id, service_title, items_json, amount_inr, currency, payment_method, status, buyer_note, download_token, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', 'upi_manual', 'created', ?, ?, ?)`
  )
    .bind(
      orderId,
      orderRef,
      user.id,
      plan.id,
      `${plan.title} (${plan.billing_label})`,
      itemsJson,
      plan.price_inr,
      buyerNote,
      downloadToken,
      now
    )
    .run();

  const orders = await listUserOrders(env, user.id);
  return json(
    {
      orderId,
      orderRef,
      planId: plan.id,
      serviceTitle: `${plan.title} (${plan.billing_label})`,
      amountInr: plan.price_inr,
      method: 'upi_manual',
      orders,
    },
    201
  );
};
