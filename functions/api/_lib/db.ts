import { randomId, randomToken, sha256Hex, timingSafeEqualStr } from './crypto';
import type { Env, SessionUser } from './types';

export const SESSION_COOKIE = 'sw_session';
export const ADMIN_COOKIE = 'sw_admin';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

// Strictly read from Cloudflare Pages encrypted env vars / secrets (no hardcoded personal PII in public repo).
export function getUpiConfig(env: Env) {
  return {
    upiId: env.UPI_ID?.trim() || null,
    payeeName: env.PAYEE_NAME?.trim() || null,
    whatsapp: env.OWNER_WHATSAPP?.trim() || null,
  };
}

export function json(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((v, k) => headers.set(k, v));
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function buildCookie(
  name: string,
  value: string,
  maxAgeSec: number,
  request: Request
): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export async function createSession(env: Env, userId: string, request: Request): Promise<string> {
  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  )
    .bind(tokenHash, userId, now + SESSION_TTL_SEC, now)
    .run();
  return buildCookie(SESSION_COOKIE, rawToken, SESSION_TTL_SEC, request);
}

export async function destroySession(env: Env, request: Request): Promise<string> {
  const rawToken = getCookie(request, SESSION_COOKIE);
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  }
  return buildCookie(SESSION_COOKIE, '', 0, request);
}

export async function getSessionUser(env: Env, request: Request): Promise<SessionUser | null> {
  const rawToken = getCookie(request, SESSION_COOKIE);
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = await sha256Hex(rawToken);
  const now = Math.floor(Date.now() / 1000);

  const row = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.phone, u.newsletter, u.role, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  )
    .bind(tokenHash, now)
    .first<{
      id: string;
      name: string;
      email: string;
      phone: string | null;
      newsletter: number;
      role: string;
      created_at: number;
    }>();

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    newsletter: row.newsletter === 1,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function verifyAdmin(env: Env, request: Request): Promise<boolean> {
  const sessionUser = await getSessionUser(env, request);
  if (sessionUser && sessionUser.role === 'admin') return true;

  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 16) return false;
  const headerKey = request.headers.get('X-Admin-Key') || '';
  if (headerKey && timingSafeEqualStr(headerKey, env.ADMIN_KEY)) return true;

  const cookieVal = getCookie(request, ADMIN_COOKIE) || '';
  const expected = await sha256Hex(`sw-admin:${env.ADMIN_KEY}`);
  return Boolean(cookieVal && timingSafeEqualStr(cookieVal, expected));
}

export function getClientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

export async function checkRateLimit(
  env: Env,
  bucket: string,
  maxHits: number,
  windowSec: number
): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?')
    .bind(bucket)
    .first<{ count: number; reset_at: number }>();

  if (!existing || existing.reset_at <= now) {
    await env.DB.prepare(
      'INSERT OR REPLACE INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)'
    )
      .bind(bucket, now + windowSec)
      .run();
    return true;
  }
  if (existing.count >= maxHits) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?')
    .bind(bucket)
    .run();
  return true;
}

export async function listUserOrders(env: Env, userId: string) {
  const res = await env.DB.prepare(
    `SELECT id, order_ref, plan_id, service_title, amount_inr, payment_method, status, utr, buyer_note, created_at, paid_at
     FROM orders
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 50`
  )
    .bind(userId)
    .all<{
      id: string;
      order_ref: string;
      plan_id: string | null;
      service_title: string;
      amount_inr: number;
      payment_method: string;
      status: string;
      utr: string | null;
      buyer_note: string | null;
      created_at: number;
      paid_at: number | null;
    }>();

  return (res.results || []).map((row) => ({
    id: row.id,
    orderRef: row.order_ref,
    planId: row.plan_id,
    service: row.service_title,
    amount: row.amount_inr,
    paymentMethod: row.payment_method,
    status: row.status,
    utr: row.utr,
    note: row.buyer_note,
    receiptUrl: `/api/orders/${encodeURIComponent(row.id)}/receipt?download=1`,
    receiptViewUrl: `/api/orders/${encodeURIComponent(row.id)}/receipt`,
    createdAt: new Date(row.created_at * 1000).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
    paidAt: row.paid_at
      ? new Date(row.paid_at * 1000).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : null,
  }));
}

export function generateOrderRef(): string {
  const d = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `SWV-${d}-${randomId('').slice(1, 7).toUpperCase()}`;
}
