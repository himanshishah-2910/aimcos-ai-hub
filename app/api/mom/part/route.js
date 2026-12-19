import { api, rpc, json, httpError } from '@/lib/server';
import { checkId } from '@/lib/mom';

export const maxDuration = 30;

// Saves one piece of the continuous meeting audio (kind 'a')
export const POST = api(async (req, ctx) => {
  const fd = await req.formData();
  const meeting = checkId(fd.get('meeting'));
  const idx = parseInt(fd.get('idx'), 10);
  const file = fd.get('file');
  if (!Number.isInteger(idx) || idx < 0 || !file || typeof file === 'string') throw httpError('Bad audio part', 400);
  const buf = Buffer.from(await file.arrayBuffer());
  await rpc('ah_mom_put', { t: ctx.token, m: meeting, k: 'a', i: idx, mt: file.type || 'audio/webm', d: buf.toString('base64') });
  return json({ ok: true });
});
