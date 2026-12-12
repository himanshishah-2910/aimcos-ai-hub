import { api, json, body, rpc } from '@/lib/server';

export const maxDuration = 60;

// Saves an uploaded image and returns a public link that Buffer downloads from.
export const POST = api(async (req, ctx) => {
  const { b64, mime = 'image/jpeg' } = await body(req);
  if (!b64 || typeof b64 !== 'string') return json({ error: 'No image received' }, 400);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return json({ error: 'Only images are supported' }, 400);
  if (b64.length > 4_200_000) return json({ error: 'Image too large — please use a smaller image' }, 400);
  const item = await rpc('ah_rec_save', { t: ctx.token, k: 'media', rid: null, d: { b64, mime, at: new Date().toISOString() } });
  const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : mime === 'image/webp' ? 'webp' : 'jpg';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  return json({ id: item.id, url: `${proto}://${host}/m/${item.id}.${ext}` });
});
