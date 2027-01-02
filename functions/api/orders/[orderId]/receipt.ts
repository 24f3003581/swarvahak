import { timingSafeEqualStr } from '../../_lib/crypto';
import { getSessionUser, json, verifyAdmin } from '../../_lib/db';
import type { Env } from '../../_lib/types';

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const orderId = String(params.orderId || '');
  const tokenParam = new URL(request.url).searchParams.get('t') || '';

  const order = await env.DB.prepare(
    `SELECT o.id, o.order_ref, o.user_id, o.service_title, o.items_json, o.amount_inr, o.payment_method,
            o.status, o.utr, o.buyer_note, o.download_token, o.created_at, o.paid_at,
            u.name, u.email, u.phone
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`
  )
    .bind(orderId)
    .first<{
      id: string; order_ref: string; user_id: string; service_title: string; items_json: string;
      amount_inr: number; payment_method: string; status: string; utr: string | null;
      buyer_note: string | null; download_token: string; created_at: number; paid_at: number | null;
      name: string; email: string; phone: string | null;
    }>();

  if (!order) return json({ error: 'Receipt not found' }, 404);
  const sessionUser = await getSessionUser(env, request);
  const isAdmin = await verifyAdmin(env, request);
  const ownsViaSession = Boolean(sessionUser && sessionUser.id === order.user_id);
  const ownsViaToken = Boolean(tokenParam && tokenParam.length >= 24 && timingSafeEqualStr(tokenParam, order.download_token));
  if (!ownsViaSession && !ownsViaToken && !isAdmin) return json({ error: 'Unauthorized' }, 401);

  let items: Array<{ title: string; billingLabel?: string; unitPrice?: number; qty?: number }> = [];
  try { items = JSON.parse(order.items_json); } catch { items = []; }

  const createdStr = new Date(order.created_at * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  const paidStr = order.paid_at ? new Date(order.paid_at * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : 'Pending Verification';
  const statusColor = order.status === 'paid' ? '#047857' : order.status === 'rejected' ? '#b91c1c' : '#b45309';
  const statusLabel = order.status === 'paid' ? 'PAID & VERIFIED' : order.status === 'rejected' ? 'REJECTED' : order.status === 'pending_review' ? 'AWAITING VERIFICATION' : 'UNPAID / CREATED';

  const rowsHtml = items.map((i) => `<tr>
    <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;">${esc(i.title)} <span style="color:#64748b;font-size:12px;">(${esc(i.billingLabel || '')})</span></td>
    <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:center;">${Number(i.qty) || 1}</td>
    <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">₹${(Number(i.unitPrice) || order.amount_inr) * (Number(i.qty) || 1)}</td>
  </tr>`).join('');

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>Receipt ${esc(order.order_ref)} — SwarVahak</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#0f172a;padding:32px;margin:0}.card{max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:36px;box-shadow:0 8px 30px rgba(15,23,42,.06)}.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:20px;margin-bottom:24px}.badge{display:inline-block;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.08em;color:#fff;background:${statusColor}}table{width:100%;border-collapse:collapse;font-size:14px;margin-top:16px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:13px;margin-bottom:20px;background:#f8fafc;padding:16px;border-radius:10px}.print-btn{margin-top:24px;padding:10px 18px;border:none;border-radius:8px;background:#0f172a;color:#fff;font-weight:600;cursor:pointer}@media print{.print-btn{display:none}body{background:#fff;padding:0}.card{box-shadow:none;border:none}}</style></head>
<body><div class="card"><div class="top"><div><h1 style="margin:0;font-size:22px;letter-spacing:-.02em;">SWARVAHAK</h1><p style="margin:4px 0 0;color:#64748b;font-size:13px;">Own-SIM Voice AI · Managed Convenience &amp; Hardware</p><p style="margin:2px 0 0;color:#64748b;font-size:12px;">swarvahak.pages.dev · @SwarVahak</p></div><div style="text-align:right"><span class="badge">${statusLabel}</span><p style="margin:8px 0 0;font-family:monospace;font-size:13px;color:#334155;">${esc(order.order_ref)}</p></div></div>
<div class="meta"><div><strong>Billed To</strong><br/>${esc(order.name)}<br/>${esc(order.email)}${order.phone ? `<br/>${esc(order.phone)}` : ''}</div><div><strong>Payment Details</strong><br/>Created: ${esc(createdStr)}<br/>Verified: ${esc(paidStr)}<br/>12-Digit UTR: <code>${esc(order.utr || '—')}</code></div></div>
<table><thead><tr style="color:#64748b;font-size:11px;text-transform:uppercase;letter-spacing:.08em;"><th style="text-align:left;padding-bottom:8px;border-bottom:1px solid #cbd5e1;">Plan</th><th style="text-align:center;padding-bottom:8px;border-bottom:1px solid #cbd5e1;">Qty</th><th style="text-align:right;padding-bottom:8px;border-bottom:1px solid #cbd5e1;">Amount</th></tr></thead><tbody>${rowsHtml}</tbody><tfoot><tr><td colspan="2" style="padding-top:16px;font-weight:700;font-size:15px;">Total (${esc(order.payment_method)})</td><td style="padding-top:16px;text-align:right;font-family:monospace;font-weight:700;font-size:18px;">₹${order.amount_inr}</td></tr></tfoot></table>
${order.buyer_note ? `<p style="margin-top:18px;font-size:13px;color:#334155;"><strong>Buyer Note:</strong> ${esc(order.buyer_note)}</p>` : ''}
<p style="margin-top:28px;font-size:11px;color:#64748b;line-height:1.6;">Generated from the SwarVahak server ledger. Personal own-SIM options are strictly for consented personal use; commercial reminder routing requires TRAI/DLT-compliant Indian CPaaS (1600xx service series).</p><button class="print-btn" onclick="window.print()">Print / Save as PDF</button></div></body></html>`;

  const downloadMode = new URL(request.url).searchParams.get('download') === '1';
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(downloadMode ? { 'Content-Disposition': `attachment; filename="SwarVahak-Receipt-${order.order_ref}.html"` } : {}),
    },
  });
};
