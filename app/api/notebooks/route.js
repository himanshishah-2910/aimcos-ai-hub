import { api, json, body, rpc } from '@/lib/server';
import { chunkText, tablesToText, requireNotebook } from '@/lib/nb';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const b = await body(req);
  const t = ctx.token;
  switch (b.op) {
    case 'counts':
      return json({ counts: (await rpc('ah_nb_counts', { t })) || {} });
    case 'sources':
      requireNotebook(b.nb);
      return json({ items: (await rpc('ah_nb_sources_list', { t, nb: b.nb })) || [] });
    case 'add_source': {
      requireNotebook(b.nb);
      const tables = Array.isArray(b.tables) ? b.tables.slice(0, 20).map((tb) => ({ name: String(tb.name || 'Table'), columns: (tb.columns || []).map(String), rows: (tb.rows || []).slice(0, 10000) })) : [];
      let text = String(b.body || '');
      if (tables.length) text = [text, tablesToText(tables)].filter(Boolean).join('\n\n');
      text = text.slice(0, 3_000_000);
      if (!text.trim()) return json({ error: 'No readable text found in this file' }, 400);
      const chunks = chunkText(text);
      const r = await rpc('ah_nb_add_source', {
        t,
        nb: b.nb,
        src: { name: String(b.name || 'Source').slice(0, 200), kind: b.kind || 'text', body: text, tables, meta: b.meta || {} },
        chunks,
      });
      return json(r);
    }
    case 'delete_source':
      await rpc('ah_nb_delete_source', { t, sid: b.id });
      return json({ ok: true });
    case 'tables':
      requireNotebook(b.nb);
      return json({ tables: (await rpc('ah_nb_tables', { t, nb: b.nb, ids: b.ids?.length ? b.ids : null })) || [] });
    default:
      return json({ error: 'Unknown action' }, 400);
  }
});
