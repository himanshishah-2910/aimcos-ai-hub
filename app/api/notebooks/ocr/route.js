import { api, json, body } from '@/lib/server';
import { chat } from '@/lib/ai';

export const maxDuration = 60;

// Reads a photo / scanned page with AI vision: text (any language) + tables
export const POST = api(async (req, ctx) => {
  const { b64, mime = 'image/jpeg', name = '' } = await body(req);
  if (!b64) return json({ error: 'No image received' }, 400);
  const s = await ctx.settings();
  const m = await chat(
    s,
    [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Read this image${name ? ` (${name})` : ''} completely.
Return JSON: {"text":"all readable text, in its original language and reading order, keep headings and line breaks","tables":[{"name":"short name","columns":["..."],"rows":[["..."]]}],"description":"one line: what this image is"}
If there is a table, also put it in "tables" with every row. If it is a chart, put its data in a table. If there is no text, describe the image in "text".`,
          },
          { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}`, detail: 'high' } },
        ],
      },
    ],
    { json: true, temperature: 0, max_tokens: 6000 }
  );
  let d = {};
  try {
    d = JSON.parse(m.content);
  } catch {
    d = { text: m.content };
  }
  return json({ text: d.text || '', tables: Array.isArray(d.tables) ? d.tables : [], description: d.description || '' });
});
