import { api, rpc, json, body } from '@/lib/server';
import demo from '@/data/hr-demo.json';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ALL_KINDS = ['hr_dept', 'hr_emp', 'hr_att', 'hr_leave', 'hr_payroll', 'hr_role', 'hr_training', 'hr_session', 'hr_attempt', 'hr_sop', 'hr_settings', 'hr_grievance'];

async function inBatches(items, n, fn) {
  for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn));
}

// Loads the bundled demo company. Runs only when HR is empty, unless {reset:true} (wipes all HR data first).
export const POST = api(async (req, ctx) => {
  const { reset } = await body(req).catch(() => ({}));
  if (reset) {
    const lists = await Promise.all(ALL_KINDS.map((k) => rpc('ah_rec_list', { t: ctx.token, k, lim: 5000 })));
    const ids = lists.flatMap((l) => (l || []).map((r) => r.id));
    await inBatches(ids, 15, (rid) => rpc('ah_rec_delete', { t: ctx.token, rid }));
  } else {
    const existing = await rpc('ah_rec_list', { t: ctx.token, k: 'hr_emp', lim: 1 });
    if (existing?.length) return json({ skipped: true });
  }
  await inBatches(demo, 12, (r) => rpc('ah_rec_save', { t: ctx.token, k: r.kind, rid: r.id, d: r.data }));
  return json({ ok: true, count: demo.length });
});
