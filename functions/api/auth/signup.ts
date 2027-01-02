import { hashPassword, randomId } from '../_lib/crypto';
import { checkRateLimit, createSession, getClientIp, json } from '../_lib/db';
import { sendWelcomeEmail } from '../_lib/email';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const ip = getClientIp(request);
  const allowed = await checkRateLimit(env, `signup:${ip}`, 10, 600);
  if (!allowed) return json({ error: 'Too many signup attempts. Please wait a few minutes.' }, 429);

  let body: { name?: string; email?: string; password?: string; phone?: string; newsletter?: boolean };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const name = String(body.name || '').trim().slice(0, 80);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
  const phone = body.phone ? String(body.phone).trim().slice(0, 24) : null;
  const password = String(body.password || '');
  const newsletter = body.newsletter === false ? 0 : 1;

  if (name.length < 2) return json({ error: 'Please enter your full name.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Please enter a valid email address.' }, 400);
  }
  if (password.length < 8 || password.length > 128) {
    return json({ error: 'Password must be 8–128 characters long.' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) {
    return json({ error: 'An account with this email already exists. Please log in.' }, 409);
  }

  const id = randomId('usr');
  const passwordHash = await hashPassword(password);
  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(
    'INSERT INTO users (id, name, email, phone, password_hash, newsletter, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(id, name, email, phone, passwordHash, newsletter, 'customer', now)
    .run();

  const cookie = await createSession(env, id, request);
  waitUntil(sendWelcomeEmail(env, email, name));

  return json(
    {
      user: {
        id,
        name,
        email,
        phone,
        newsletter: newsletter === 1,
        role: 'customer',
        createdAt: now,
      },
      orders: [],
    },
    201,
    { 'Set-Cookie': cookie }
  );
};
