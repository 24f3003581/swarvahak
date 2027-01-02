import { hashPassword, verifyPassword } from '../_lib/crypto';
import { checkRateLimit, getClientIp, getSessionUser, json } from '../_lib/db';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: 'Authentication required' }, 401);

  const allowed = await checkRateLimit(env, `pw:${user.id}:${getClientIp(request)}`, 6, 600);
  if (!allowed) return json({ error: 'Too many attempts. Please wait.' }, 429);

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  if (newPassword.length < 8 || newPassword.length > 128) {
    return json({ error: 'New password must be 8–128 characters long.' }, 400);
  }

  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ password_hash: string }>();

  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    return json({ error: 'Current password is incorrect.' }, 403);
  }

  const newHash = await hashPassword(newPassword);
  await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .bind(newHash, user.id)
    .run();

  return json({ ok: true });
};
