import { getSessionUser, json, listUserOrders } from '../_lib/db';
import type { Env } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  if (!user) return json({ user: null, orders: [] }, 200);
  const orders = await listUserOrders(env, user.id);
  return json({ user, orders }, 200);
};
