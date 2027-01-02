import { destroySession, json } from '../_lib/db';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const clearCookie = await destroySession(env, request);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
};
