import { getSessionUser, json } from '../_lib/db';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: 'Authentication required' }, 401);

  let body: { newsletter?: boolean };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const nextVal = body.newsletter ? 1 : 0;
  await env.DB.prepare('UPDATE users SET newsletter = ? WHERE id = ?')
    .bind(nextVal, user.id)
    .run();

  return json({ user: { ...user, newsletter: nextVal === 1 } });
};
