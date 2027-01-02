import { verifyPassword } from '../_lib/crypto';
import { checkRateLimit, createSession, getClientIp, json, listUserOrders } from '../_lib/db';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const ip = getClientIp(request);
  const allowed = await checkRateLimit(env, `login:${ip}`, 15, 300);
  if (!allowed) return json({ error: 'Too many login attempts. Please wait 5 minutes.' }, 429);

  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
  const password = String(body.password || '');
  if (!email || !password || password.length > 128) {
    return json({ error: 'Email and password are required.' }, 400);
  }
  const emailAllowed = await checkRateLimit(env, `login-email:${email}`, 10, 600);
  if (!emailAllowed) return json({ error: 'Too many attempts for this email. Wait 10 minutes.' }, 429);

  const row = await env.DB.prepare(
    'SELECT id, name, email, phone, password_hash, newsletter, role, created_at FROM users WHERE email = ?'
  )
    .bind(email)
    .first<{
      id: string;
      name: string;
      email: string;
      phone: string | null;
      password_hash: string;
      newsletter: number;
      role: string;
      created_at: number;
    }>();

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return json({ error: 'Invalid email or password.' }, 401);
  }

  const cookie = await createSession(env, row.id, request);
  const orders = await listUserOrders(env, row.id);

  return json(
    {
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        newsletter: row.newsletter === 1,
        role: row.role,
        createdAt: row.created_at,
      },
      orders,
    },
    200,
    { 'Set-Cookie': cookie }
  );
};
