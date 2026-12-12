import { api, json, body, rpc } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const b = await body(req);
  const t = ctx.token;
  switch (b.op) {
    case 'counts':
      return json({ counts: (await rpc('ah_att_counts', { t })) || {} });
    case 'attendees':
      return json({ items: (await rpc('ah_att_list', { t, ev: b.eventId })) || [] });
    case 'import': {
      const rows = Array.isArray(b.rows) ? b.rows.slice(0, 5000) : [];
      let added = 0;
      let skipped = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const r = await rpc('ah_att_import', { t, ev: b.eventId, rows: rows.slice(i, i + 500), src: b.source || 'sheet' });
        added += r.added;
        skipped += r.skipped;
      }
      return json({ added, skipped });
    }
    case 'mark':
      return json({ updated: await rpc('ah_att_mark', { t, ids: b.ids || [], val: !!b.val }) });
    case 'update':
      await rpc('ah_att_update', { t, aid: b.id, n: b.name || '', p: b.phone || '', e: b.email || '' });
      return json({ ok: true });
    case 'delete':
      return json({ deleted: await rpc('ah_att_delete', { t, ids: b.ids || [] }) });
    default:
      return json({ error: 'Unknown action' }, 400);
  }
});
