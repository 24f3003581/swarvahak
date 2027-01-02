import { base64ToUint8Array } from '../_lib/crypto';
import { getSessionUser, json } from '../_lib/db';
import type { Env } from '../_lib/types';

// Serves private UPI QR strictly to authenticated users (zero anonymous scraping).
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  if (!user) {
    return json({ error: 'Sign in required to view payment QR.' }, 401);
  }

  const full = new URL(request.url).searchParams.get('full') === '1';
  const assetKey = full ? 'private-upi-qr-full' : 'private-upi-qr';

  const meta = await env.DB.prepare(
    'SELECT filename, content_type FROM asset_meta WHERE asset_key = ?'
  )
    .bind(assetKey)
    .first<{ filename: string; content_type: string }>();

  if (!meta) return json({ error: 'QR asset unavailable' }, 404);

  const chunks = await env.DB.prepare(
    'SELECT data_b64 FROM asset_chunks WHERE asset_key = ? ORDER BY chunk_index ASC'
  )
    .bind(assetKey)
    .all<{ data_b64: string }>();

  const binary = base64ToUint8Array((chunks.results || []).map((c) => c.data_b64).join(''));
  const headers: Record<string, string> = {
    'Content-Type': meta.content_type,
    'Content-Length': String(binary.byteLength),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (full) {
    headers['Content-Disposition'] = 'attachment; filename="SwarVahak-UPI-QR.png"';
  }
  return new Response(binary, { headers });
};
