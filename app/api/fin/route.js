import { api, rpc, json, body, httpError } from '@/lib/server';

export const dynamic = 'force-dynamic';

export const FIN_KINDS = ['fin_party', 'fin_product', 'fin_sale', 'fin_purchase', 'fin_expense', 'fin_quote', 'fin_export', 'fin_settings'];

export const GET = api(async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const kinds = String(u.get('kinds') || '').split(',').filter(Boolean);
  if (!kinds.length || !kinds.every((k) => FIN_KINDS.includes(k))) throw httpError('Bad kind', 400);
  const out = {};
  await Promise.all(kinds.map(async (k) => (out[k] = (await rpc('ah_rec_list', { t: ctx.token, k, lim: 5000 })) || [])));
  return json({ data: out });
});

// Single save, or several at once: { many: [{kind,id,data}] }
export const POST = api(async (req, ctx) => {
  const b = await body(req);
  const list = b.many || [b];
  if (!list.every((x) => FIN_KINDS.includes(x.kind))) throw httpError('Bad kind', 400);
  const items = [];
  for (let i = 0; i < list.length; i += 10) {
    const part = await Promise.all(list.slice(i, i + 10).map((x) => rpc('ah_rec_save', { t: ctx.token, k: x.kind, rid: x.id || null, d: x.data || {} })));
    items.push(...part);
  }
  return json(b.many ? { items } : { item: items[0] });
});

export const DELETE = api(async (req, ctx) => {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) throw httpError('Missing id', 400);
  await rpc('ah_rec_delete', { t: ctx.token, rid: id });
  return json({ ok: true });
});
