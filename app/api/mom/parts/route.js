import { api, rpc, json, httpError } from '@/lib/server';
import { checkId } from '@/lib/mom';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// ?meeting=..&list=1  -> what is stored
// ?meeting=..&kind=a|t|c&from=0 -> parts (paged)
export const GET = api(async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const meeting = checkId(u.get('meeting'));
  if (u.get('list')) return json({ items: (await rpc('ah_mom_list', { t: ctx.token, m: meeting })) || [] });
  const kind = u.get('kind');
  if (!['a', 't', 'c'].includes(kind)) throw httpError('Bad kind', 400);
  const lim = kind === 'a' ? 15 : 500;
  const items = (await rpc('ah_mom_get', { t: ctx.token, m: meeting, k: kind, from_i: parseInt(u.get('from') || '0', 10) || 0, lim })) || [];
  return json({ items, more: items.length === lim });
});

export const DELETE = api(async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const meeting = checkId(u.get('meeting'));
  const kind = u.get('kind');
  await rpc('ah_mom_delete', { t: ctx.token, m: meeting, k: kind && ['a', 't', 'c'].includes(kind) ? kind : null });
  return json({ ok: true });
});
