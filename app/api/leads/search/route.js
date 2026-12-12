import { api, json, body } from '@/lib/server';
import { UA, decodeEntities, domainOf, normalizeUrl } from '@/lib/web';

export const maxDuration = 60;

const SKIP = [
  'justdial.com', 'indiamart.com', 'tradeindia.com', 'linkedin.com', 'facebook.com', 'instagram.com',
  'youtube.com', 'wikipedia.org', 'twitter.com', 'x.com', 'quora.com', 'reddit.com', 'sulekha.com',
  'amazon.in', 'amazon.com', 'flipkart.com', 'google.com', 'glassdoor', 'naukri.com', 'indeed.com',
  'ambitionbox.com', 'zaubacorp.com', 'tofler.in', 'exportersindia.com', 'yellowpages', 'clutch.co',
  'pinterest.', 'medium.com', 'yelp.', 'tripadvisor.', 'magicpin.in', 'practo.com', 'zomato.com',
];
const isDirectory = (u) => SKIP.some((d) => domainOf(u).includes(d));

async function serperPlaces(key, q, count) {
  const out = [];
  for (let page = 1; page <= 6 && out.length < count; page++) {
    const r = await fetch('https://google.serper.dev/places', {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, gl: 'in', hl: 'en', page }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Serper: ' + (d.message || r.statusText));
    const places = d.places || [];
    if (!places.length) break;
    for (const p of places)
      out.push({
        name: p.title,
        website: p.website || '',
        phone: p.phoneNumber || '',
        address: p.address || '',
        rating: p.rating ? `${p.rating} ★ (${p.ratingCount || 0})` : '',
        category: p.category || '',
        snippet: '',
        source: 'Google Maps (Serper)',
      });
  }
  return out;
}

async function serperWeb(key, q, count) {
  const r = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, gl: 'in', hl: 'en', num: Math.min(100, Math.max(20, count * 3)) }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Serper: ' + (d.message || r.statusText));
  return (d.organic || []).map((o) => ({
    name: o.title,
    website: o.link,
    phone: '',
    address: '',
    rating: '',
    category: '',
    snippet: o.snippet || '',
    source: 'Google (Serper)',
  }));
}

async function brave(key, q, count) {
  const out = [];
  for (let offset = 0; offset < 5 && out.length < count * 3; offset++) {
    const r = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=20&offset=${offset}&country=in`,
      { headers: { 'X-Subscription-Token': key, Accept: 'application/json' } }
    );
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Brave: ' + (d?.error?.detail || r.statusText));
    const res = d.web?.results || [];
    if (!res.length) break;
    for (const o of res)
      out.push({
        name: o.title?.replace(/<[^>]+>/g, ''),
        website: o.url,
        phone: '',
        address: '',
        rating: '',
        category: '',
        snippet: (o.description || '').replace(/<[^>]+>/g, ''),
        source: 'Brave Search',
      });
    if (!d.query?.more_results_available) break;
  }
  return out;
}

async function duckduckgo(q) {
  const r = await fetch('https://html.duckduckgo.com/html/', {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ q, kl: 'in-en' }).toString(),
  });
  if (!r.ok) throw new Error('Free search is busy right now — please add a Serper key in Settings');
  const html = await r.text();
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let m;
  while ((m = re.exec(html))) {
    let href = decodeEntities(m[1]);
    const u = href.match(/uddg=([^&]+)/);
    if (u) href = decodeURIComponent(u[1]);
    if (href.includes('duckduckgo.com/y.js')) continue;
    out.push({
      name: decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim(),
      website: href,
      phone: '',
      address: '',
      rating: '',
      category: '',
      snippet: decodeEntities((m[3] || '').replace(/<[^>]+>/g, '')).trim(),
      source: 'DuckDuckGo (free)',
    });
  }
  if (!out.length) throw new Error('Free search returned nothing (it may be rate-limited) — add a Serper key in Settings');
  return out;
}

export const POST = api(async (req, ctx) => {
  const { keyword, location = '', count = 10, provider: p } = await body(req);
  if (!keyword) return json({ error: 'Enter a keyword or company name' }, 400);
  const s = await ctx.settings();
  const n = Math.min(Math.max(Number(count) || 10, 1), 60);
  let provider = p || s.search_provider || (s.serper_key ? 'serper_places' : s.brave_key ? 'brave' : 'free');
  if (provider.startsWith('serper') && !s.serper_key) return json({ error: 'Serper key missing — add it in Settings → Lead Search' }, 400);
  if (provider === 'brave' && !s.brave_key) return json({ error: 'Brave key missing — add it in Settings → Lead Search' }, 400);

  const q = location ? `${keyword} in ${location}` : keyword;
  const webQ = location ? `${keyword} ${location} contact` : `${keyword} contact`;
  let raw = [];
  if (provider === 'serper_places') raw = await serperPlaces(s.serper_key.trim(), q, n);
  else if (provider === 'serper_web') raw = await serperWeb(s.serper_key.trim(), webQ, n);
  else if (provider === 'brave') raw = await brave(s.brave_key.trim(), webQ, n);
  else raw = await duckduckgo(webQ);

  const seen = new Set();
  const leads = [];
  for (const l of raw) {
    if (l.website && provider !== 'serper_places' && isDirectory(l.website)) continue;
    const key = l.website ? domainOf(l.website) : `${l.name}|${l.phone}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (l.website) l.website = normalizeUrl(l.website);
    l.name = (l.name || domainOf(l.website)).replace(/\s*[|\-–—]\s*.{0,60}$/, '').trim() || l.name;
    leads.push({ ...l, emails: [], id: Math.random().toString(36).slice(2, 10) });
    if (leads.length >= n) break;
  }
  return json({ leads, provider, query: q });
});
