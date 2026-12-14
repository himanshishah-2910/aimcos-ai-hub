import { api, json, body, rpc } from '@/lib/server';
import { chat, cleanHistory, LANG_NAMES } from '@/lib/ai';
import { loadContent, loadTables, profileTables, queryTable, requireNotebook } from '@/lib/nb';

export const maxDuration = 90;

const TOOL = {
  type: 'function',
  function: {
    name: 'query_table',
    description:
      'Exact calculation on spreadsheet data in the sources: count/sum/avg/min/max, optionally grouped, with filters; or agg "list" to return matching rows. Use this for any number, total, ranking or count question about table data.',
    parameters: {
      type: 'object',
      properties: {
        table: { type: 'string', description: 'table name' },
        source: { type: 'string', description: 'source file name (optional)' },
        agg: { type: 'string', enum: ['count', 'sum', 'avg', 'min', 'max', 'list'] },
        value_column: { type: 'string' },
        group_by: { type: 'string' },
        filters: {
          type: 'array',
          items: {
            type: 'object',
            properties: { column: { type: 'string' }, op: { type: 'string', enum: ['=', '!=', 'contains', '>', '<', '>=', '<='] }, value: { type: 'string' } },
            required: ['column', 'op', 'value'],
          },
        },
        sort: { type: 'string', enum: ['desc', 'asc'] },
        limit: { type: 'integer' },
      },
      required: ['agg'],
    },
  },
};

export const POST = api(async (req, ctx) => {
  const { nb, ids, messages = [], lang, persona } = await body(req);
  requireNotebook(nb);
  const s = await ctx.settings();
  const last = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const prevUser = [...messages].reverse().filter((m) => m.role === 'user')[1]?.content || '';

  // 1) context: whole notebook if small, otherwise best-matching passages
  const content = await loadContent(ctx.token, nb, ids);
  const totalChars = content.reduce((a, c) => a + (c.body || '').length, 0);
  let passages = [];
  if (totalChars <= 45000) {
    content.forEach((c) => {
      const body = c.body || '';
      for (let i = 0; i < body.length; i += 3000) passages.push({ source: c.name, content: body.slice(i, i + 3000) });
    });
  } else {
    const q1 = (await rpc('ah_nb_search', { t: ctx.token, nb, q: last, ids: ids?.length ? ids : null, k: 10 })) || [];
    const q2 = prevUser && q1.length < 6 ? (await rpc('ah_nb_search', { t: ctx.token, nb, q: `${prevUser} ${last}`, ids: ids?.length ? ids : null, k: 6 })) || [] : [];
    const seen = new Set();
    passages = [...q1, ...q2].filter((p) => (seen.has(p.id) ? false : seen.add(p.id))).slice(0, 12);
    if (!passages.length) {
      // nothing matched: give the opening of each source so general questions still work
      content.forEach((c) => passages.push({ source: c.name, content: (c.body || '').slice(0, 2500) }));
      passages = passages.slice(0, 8);
    }
  }

  const tables = await loadTables(ctx.token, nb, ids);
  const profile = tables.length ? profileTables(tables).map((p) => ({ source: p.source, table: p.table, rows: p.rows, columns: p.columns.map((c) => `${c.name} (${c.type})`) })) : [];

  const numbered = passages.map((p, i) => `[${i + 1}] (${p.source})\n${p.content}`).join('\n\n');
  const system = `${persona ? `You are ${persona}. ` : ''}You are a helpful assistant that answers ONLY from the user's uploaded sources (a notebook).
Rules:
- Use only the SOURCE PASSAGES below${tables.length ? ' and the query_table tool for spreadsheet calculations' : ''}. Never use outside knowledge.
- Cite the passages you used like [1], [2] right after the sentence.
- If the answer is not in the sources, say clearly that it is not mentioned in the sources, and suggest what the sources do cover.
- For numbers, totals, counts or rankings from spreadsheets, ALWAYS call query_table — do not estimate.
- Be clear and friendly. Use short paragraphs or short bullet lists when helpful.
- Reply in ${lang && LANG_NAMES[lang] ? LANG_NAMES[lang] : 'the same language as the user\'s latest message (English, Hindi or Gujarati)'}.
${tables.length ? `SPREADSHEET TABLES AVAILABLE:\n${JSON.stringify(profile)}` : ''}
SOURCE PASSAGES:
${numbered || '(no text found)'}`;

  const msgs = [{ role: 'system', content: system }, ...cleanHistory(messages, 12)];
  const calcs = [];
  let reply = '';
  for (let i = 0; i < 5; i++) {
    const m = await chat(s, msgs, { tools: tables.length ? [TOOL] : undefined, temperature: 0.2, max_tokens: 1500 });
    if (!m.tool_calls?.length) {
      reply = m.content || '';
      break;
    }
    msgs.push(m);
    for (const call of m.tool_calls) {
      let args = {};
      try {
        args = JSON.parse(call.function.arguments || '{}');
      } catch {}
      const result = queryTable(tables, args);
      calcs.push({ args, result: result.results ? result.results.slice(0, 10) : result.result ?? result.matched });
      msgs.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 12000) });
    }
  }
  const used = [...new Set([...reply.matchAll(/\[(\d+)\]/g)].map((x) => Number(x[1])))].filter((n) => n >= 1 && n <= passages.length);
  const citations = used.map((n) => ({ n, source: passages[n - 1].source, excerpt: passages[n - 1].content.slice(0, 600) }));
  return json({ reply, citations, calcs });
});
