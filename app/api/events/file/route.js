import { api, json, body, rpc } from '@/lib/server';

export const maxDuration = 60;

// Brochure / attachment for event mails (PDF, image, doc) — max ~3 MB
export const POST = api(async (req, ctx) => {
  const { b64, mime = 'application/octet-stream', name = 'attachment' } = await body(req);
  if (!b64) return json({ error: 'No file received' }, 400);
  if (b64.length > 4_200_000) return json({ error: 'File is larger than 3 MB — please compress it (e.g. smallpdf.com) and try again' }, 400);
  const item = await rpc('ah_rec_save', {
    t: ctx.token,
    k: 'file',
    rid: null,
    d: { b64, mime, name: String(name).slice(0, 120), size: Math.round((b64.length * 3) / 4), at: new Date().toISOString() },
  });
  return json({ id: item.id, name, size: Math.round((b64.length * 3) / 4) });
});
