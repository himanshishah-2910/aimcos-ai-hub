import { api, rpc, json, body } from '@/lib/server';
import demo from '@/data/fin-demo.json';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const KINDS = ['fin_party', 'fin_product', 'fin_sale', 'fin_purchase', 'fin_expense', 'fin_quote', 'fin_export', 'fin_settings'];

async function inBatches(items, n, fn) {
  for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn));
}

// Loads the demo books. Only when Finance is empty, unless {reset:true} (wipes Finance data first).
export const POST = api(async (req, ctx) => {
  const { reset } = await body(req).catch(() => ({}));
  if (reset) {
    const lists = await Promise.all(KINDS.map((k) => rpc('ah_rec_list', { t: ctx.token, k, lim: 5000 })));
    await inBatches(lists.flatMap((l) => (l || []).map((r) => r.id)), 15, (rid) => rpc('ah_rec_delete', { t: ctx.token, rid }));
  } else {
    const existing = await rpc('ah_rec_list', { t: ctx.token, k: 'fin_party', lim: 1 });
    if (existing?.length) return json({ skipped: true });
  }
  await inBatches(demo, 12, (r) => rpc('ah_rec_save', { t: ctx.token, k: r.kind, rid: r.id, d: r.data }));
  return json({ ok: true, count: demo.length });
});
