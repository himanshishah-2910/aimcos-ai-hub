import { api, rpc, json, body, httpError } from '@/lib/server';

export const dynamic = 'force-dynamic';

// HR data. Grievances are NOT served here — they need the HR password (/api/hr/grievance).
export const HR_KINDS = ['hr_dept', 'hr_emp', 'hr_att', 'hr_leave', 'hr_payroll', 'hr_role', 'hr_training', 'hr_session', 'hr_attempt', 'hr_sop', 'hr_settings'];

export const GET = api(async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const kinds = String(u.get('kinds') || u.get('kind') || '').split(',').filter(Boolean);
  if (!kinds.length || !kinds.every((k) => HR_KINDS.includes(k))) throw httpError('Bad kind', 400);
  const out = {};
  await Promise.all(kinds.map(async (k) => (out[k] = (await rpc('ah_rec_list', { t: ctx.token, k, lim: 3000 })) || [])));
  return json({ data: out });
});

export const POST = api(async (req, ctx) => {
  const { kind, id, data } = await body(req);
  if (!HR_KINDS.includes(kind)) throw httpError('Bad kind', 400);
  const item = await rpc('ah_rec_save', { t: ctx.token, k: kind, rid: id || null, d: data || {} });
  return json({ item });
});

export const DELETE = api(async (req, ctx) => {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) throw httpError('Missing id', 400);
  await rpc('ah_rec_delete', { t: ctx.token, rid: id });
  return json({ ok: true });
});
