import { json } from './_lib/db';
import type { Env, PlanRow } from './_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const res = await env.DB.prepare(
    `SELECT id, code, title, badge, price_inr, billing_label, short_label, summary, note, availability
     FROM plans
     WHERE active = 1
     ORDER BY sort_order ASC, created_at DESC`
  ).all<PlanRow>();

  const plans = (res.results || []).map((p) => ({
    id: p.id,
    code: p.code,
    title: p.title,
    badge: p.badge,
    priceInr: p.price_inr,
    billingLabel: p.billing_label,
    shortLabel: p.short_label,
    summary: p.summary,
    note: p.note,
    availability: p.availability,
  }));

  return json({ plans }, 200, { 'Cache-Control': 'public, max-age=30' });
};
