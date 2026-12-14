import { api, json, body } from '@/lib/server';
import { fetchPage, normalizeUrl, htmlText, titleOf } from '@/lib/web';

export const maxDuration = 30;

export const POST = api(async (req) => {
  const { url } = await body(req);
  if (!url) return json({ error: 'Enter a link' }, 400);
  const p = await fetchPage(normalizeUrl(url), 12000);
  if (!p) return json({ error: 'Could not open that page' }, 400);
  const main = p.html.match(/<(article|main)[\s\S]*?<\/\1>/i)?.[0] || p.html;
  return json({ title: titleOf(p.html) || url, text: htmlText(main).slice(0, 400000), url: p.url });
});
