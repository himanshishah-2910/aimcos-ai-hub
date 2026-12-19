import { api, rpc, json, body } from '@/lib/server';

export const dynamic = 'force-dynamic';

const KINDS = ['role', 'interview', 'agent', 'lead_search', 'mail_log', 'call', 'mail_template', 'social_post', 'event', 'notebook', 'nb_output', 'screen_session', 'meeting'];

export const GET = api(async (req, ctx) => {
  const kind = new URL(req.url).searchParams.get('kind');
  if (!KINDS.includes(kind)) return json({ error: 'Bad kind' }, 400);
  const list = await rpc('ah_rec_list', { t: ctx.token, k: kind, lim: 200 });
  return json({ items: list || [] });
});

export const POST = api(async (req, ctx) => {
  const { kind, id, data } = await body(req);
  if (!KINDS.includes(kind)) return json({ error: 'Bad kind' }, 400);
  const item = await rpc('ah_rec_save', { t: ctx.token, k: kind, rid: id || null, d: data || {} });
  return json({ item });
});

export const DELETE = api(async (req, ctx) => {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return json({ error: 'Missing id' }, 400);
  await rpc('ah_rec_delete', { t: ctx.token, rid: id });
  return json({ ok: true });
});
