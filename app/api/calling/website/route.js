import { api, json, body } from '@/lib/server';
import { fetchPage, normalizeUrl, htmlText, links, titleOf, metaContent } from '@/lib/web';

export const maxDuration = 60;

export const POST = api(async (req) => {
  const { url } = await body(req);
  if (!url) return json({ error: 'Enter a website URL' }, 400);
  const home = await fetchPage(normalizeUrl(url), 10000);
  if (!home) return json({ error: 'Could not open that website' }, 400);
  const host = new URL(home.url).hostname;
  const parts = [
    `${titleOf(home.html)}\n${metaContent(home.html, 'description')}\n${htmlText(home.html).slice(0, 3500)}`,
  ];
  const wanted = /(about|service|product|solution|contact|pricing|course|treatment|facilit)/i;
  const seen = new Set([home.url]);
  const extra = links(home.html, home.url)
    .filter((l) => {
      try {
        return new URL(l.href).hostname === host && (wanted.test(l.href) || wanted.test(l.text));
      } catch {
        return false;
      }
    })
    .filter((l) => (seen.has(l.href) ? false : seen.add(l.href)))
    .slice(0, 3);
  const pages = await Promise.all(extra.map((l) => fetchPage(l.href, 8000)));
  pages.forEach((p, i) => {
    if (p) parts.push(`--- ${extra[i].text || extra[i].href} ---\n${htmlText(p.html).slice(0, 2000)}`);
  });
  const knowledge = parts.join('\n\n').replace(/\n{3,}/g, '\n\n').slice(0, 8000);
  return json({ knowledge, title: titleOf(home.html), pages: 1 + pages.filter(Boolean).length });
});
