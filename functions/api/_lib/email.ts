import { hmacSha256Hex } from './crypto';
import type { Env } from './types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isEmailConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY || env.BREVO_API_KEY || env.GMAIL_BRIDGE_URL);
}

async function sendEmail(env: Env, to: string, subject: string, html: string): Promise<boolean> {
  if (env.RESEND_API_KEY) {
    const from = env.RESEND_FROM_EMAIL || 'SwarVahak <onboarding@resend.dev>';
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
      });
      if (res.ok) return true;
    } catch {
      // fall through
    }
  }
  if (env.BREVO_API_KEY && (env.BREVO_FROM_EMAIL || env.OWNER_ALERT_EMAIL)) {
    const senderEmail = (env.BREVO_FROM_EMAIL || env.OWNER_ALERT_EMAIL || '').trim();
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'SwarVahak', email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
      });
      if (res.ok) return true;
    } catch {
      // fall through
    }
  }
  if (env.GMAIL_BRIDGE_URL) {
    try {
      const payload = JSON.stringify({ to, subject, html });
      const sig = env.GMAIL_BRIDGE_SECRET
        ? await hmacSha256Hex(env.GMAIL_BRIDGE_SECRET, payload)
        : '';
      const res = await fetch(env.GMAIL_BRIDGE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sig ? { 'X-SwarVahak-Sig': sig } : {}),
        },
        body: payload,
      });
      if (res.ok) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function sendReceiptEmail(
  env: Env,
  opts: {
    to: string;
    name: string;
    orderRef: string;
    service: string;
    amountInr: number;
    paymentRef: string;
    receiptUrl: string;
  }
): Promise<boolean> {
  const html = `
  <div style="margin:0;padding:32px;background:#070a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#eef2f7;">
    <div style="max-width:560px;margin:0 auto;background:#0f1622;border:1px solid #24344c;border-radius:18px;padding:28px;">
      <p style="margin:0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#38bdf8;">SwarVahak · Payment Verified</p>
      <h1 style="margin:12px 0 8px;font-size:24px;color:#ffffff;">Thank you, ${escapeHtml(opts.name)}</h1>
      <p style="margin:0 0 20px;font-size:13px;color:#94a3b8;">Your Direct UPI payment is verified and saved to your SwarVahak account.</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <tr><td style="padding:8px 0;color:#94a3b8;">Order Ref</td><td style="padding:8px 0;text-align:right;font-family:monospace;color:#eef2f7;">${escapeHtml(opts.orderRef)}</td></tr>
        <tr><td style="padding:8px 0;color:#94a3b8;">Plan</td><td style="padding:8px 0;text-align:right;color:#eef2f7;">${escapeHtml(opts.service)}</td></tr>
        <tr><td style="padding:8px 0;color:#94a3b8;">Amount Paid</td><td style="padding:8px 0;text-align:right;font-family:monospace;font-weight:700;color:#f59e0b;">₹${opts.amountInr}</td></tr>
        <tr><td style="padding:8px 0;color:#94a3b8;">UTR / Ref</td><td style="padding:8px 0;text-align:right;font-family:monospace;color:#10b981;">${escapeHtml(opts.paymentRef)}</td></tr>
      </table>
      <p style="margin:22px 0 0;"><a href="${escapeHtml(opts.receiptUrl)}" style="display:inline-block;background:#38bdf8;color:#050a11;font-weight:700;padding:10px 18px;border-radius:10px;text-decoration:none;font-size:13px;">View Printable Receipt</a></p>
      <p style="margin:22px 0 0;font-size:11px;color:#64748b;">SwarVahak · swarvahak.pages.dev · Core apps and bridges remain free and open source.</p>
    </div>
  </div>`;
  return sendEmail(env, opts.to, `Receipt ${opts.orderRef} — SwarVahak (₹${opts.amountInr})`, html);
}

export async function sendAdminAlertEmail(
  env: Env,
  subject: string,
  lines: string[],
  cta?: { label: string; url: string }
): Promise<boolean> {
  if (!env.OWNER_ALERT_EMAIL) return false;
  const ctaHtml = cta
    ? `<p style="margin:20px 0;"><a href="${escapeHtml(cta.url)}" style="display:inline-block;background:#10b981;color:#050a11;font-weight:700;padding:12px 22px;border-radius:10px;text-decoration:none;font-size:14px;">${escapeHtml(cta.label)}</a></p>`
    : '';
  const html = `
  <div style="margin:0;padding:28px;background:#070a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#eef2f7;">
    <div style="max-width:540px;margin:0 auto;background:#0f1622;border:1px solid #24344c;border-radius:16px;padding:24px;">
      <p style="margin:0;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:#f59e0b;">SwarVahak · Order Alert</p>
      <h2 style="color:#ffffff;margin:10px 0 14px;font-size:20px;">${escapeHtml(subject)}</h2>
      ${lines.map((l) => `<p style="margin:6px 0;font-size:13px;color:#cbd5e1;">${escapeHtml(l)}</p>`).join('')}
      ${ctaHtml}
    </div>
  </div>`;
  return sendEmail(env, env.OWNER_ALERT_EMAIL, subject, html);
}

export async function sendWelcomeEmail(env: Env, to: string, name: string): Promise<boolean> {
  if (!isEmailConfigured(env)) return false;
  const html = `
  <div style="margin:0;padding:32px;background:#070a0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#eef2f7;">
    <div style="max-width:540px;margin:0 auto;background:#0f1622;border:1px solid #24344c;border-radius:18px;padding:28px;">
      <p style="margin:0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#38bdf8;">SwarVahak</p>
      <h1 style="margin:12px 0 8px;font-size:22px;color:#ffffff;">Welcome, ${escapeHtml(name)}</h1>
      <p style="font-size:13px;color:#94a3b8;line-height:1.6;">Your SwarVahak account is ready. Use it to view private Direct UPI details, track order approvals, and download receipts across devices.</p>
    </div>
  </div>`;
  return sendEmail(env, to, 'Welcome to SwarVahak', html);
}
