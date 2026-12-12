import { api, json, body } from '@/lib/server';
import { UA, decodeEntities, domainOf, normalizeUrl } from '@/lib/web';
import { chatJSON } from '@/lib/ai';

export const maxDuration = 120;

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

// ---------- Smart AI search ----------
async function aiPlan(s, prompt, location, n) {
  return chatJSON(
    s,
    'You are a B2B lead research assistant for India. You turn a plain-language request into (a) a list of real companies you know that match, and (b) search-engine queries to find more. Never invent companies — only list ones you are fairly confident exist. Return only JSON.',
    `Request: "${prompt}"${location ? `\nLocation: ${location}` : ''}
Return JSON:
{"location":"city/region the request is about, or empty",
 "intent":"one short line restating what is being searched",
 "companies":[{"name":"official company name","city":"city","website":"domain only if you are sure, else empty","note":"one short line: why it matches (e.g. listed on NSE/BSE, sector)"}],
 "queries":["2-3 short Google search queries that would find more such companies, e.g. 'chemical manufacturers Vadodara'"]}
List up to ${Math.min(n, 30)} companies.`,
    { max_tokens: 3000 }
  );
}

async function resolveCompany(s, provider, c) {
  const q = `${c.name} ${c.city || ''} official website`.trim();
  const base = {
    name: c.name,
    website: c.website ? normalizeUrl(c.website) : '',
    phone: '',
    address: c.city || '',
    rating: '',
    category: '',
    snippet: c.note || '',
    source: '🤖 AI knowledge',
    ai: true,
  };
  try {
    if (provider.startsWith('serper')) {
      const r = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': s.serper_key.trim(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ q, gl: 'in', hl: 'en', num: 10 }),
      });
      const d = await r.json().catch(() => ({}));
      const kg = d.knowledgeGraph || {};
      const attrs = kg.attributes || {};
      const site = kg.website || (d.organic || []).map((o) => o.link).find((u) => u && !isDirectory(u));
      return {
        ...base,
        website: base.website || (site ? normalizeUrl(site) : ''),
        phone: attrs.Phone || attrs['Customer service'] || '',
        address: attrs.Address || attrs.Headquarters || base.address,
        category: kg.type || '',
        source: '🤖 AI + Google verified',
      };
    }
    let list = [];
    if (provider === 'brave') list = await brave(s.brave_key.trim(), q, 1);
    else list = await duckduckgo(q);
    const hit = list.find((x) => x.website && !isDirectory(x.website));
    return { ...base, website: base.website || (hit ? normalizeUrl(hit.website) : ''), source: '🤖 AI + web verified' };
  } catch {
    return base;
  }
}

async function runProvider(s, provider, q, webQ, n) {
  if (provider === 'serper_places') return serperPlaces(s.serper_key.trim(), q, n);
  if (provider === 'serper_web') return serperWeb(s.serper_key.trim(), webQ, n);
  if (provider === 'brave') return brave(s.brave_key.trim(), webQ, n);
  return duckduckgo(webQ);
}

function dedupe(raw, provider, n) {
  const seen = new Set();
  const leads = [];
  for (const l of raw) {
    if (l.website && !l.ai && provider !== 'serper_places' && isDirectory(l.website)) continue;
    const key = l.website ? domainOf(l.website) : `${(l.name || '').toLowerCase()}|${l.phone}`;
    const nameKey = (l.name || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14);
    if (!key || seen.has(key) || (nameKey && seen.has('n:' + nameKey))) continue;
    seen.add(key);
    if (nameKey) seen.add('n:' + nameKey);
    if (l.website) l.website = normalizeUrl(l.website);
    if (!l.ai) l.name = (l.name || domainOf(l.website)).replace(/\s*[|\-–—]\s*.{0,60}$/, '').trim() || l.name;
    leads.push({ ...l, emails: [], id: Math.random().toString(36).slice(2, 10) });
    if (leads.length >= n) break;
  }
  return leads;
}

export const POST = api(async (req, ctx) => {
  const { keyword, location = '', count = 10, provider: p, smart = false } = await body(req);
  if (!keyword) return json({ error: 'Enter what you are looking for' }, 400);
  const s = await ctx.settings();
  const n = Math.min(Math.max(Number(count) || 10, 1), 60);
  let provider = p || s.search_provider || (s.serper_key ? 'serper_places' : s.brave_key ? 'brave' : 'free');
  if (provider.startsWith('serper') && !s.serper_key) return json({ error: 'Serper key missing — add it in Settings → Lead Search' }, 400);
  if (provider === 'brave' && !s.brave_key) return json({ error: 'Brave key missing — add it in Settings → Lead Search' }, 400);

  if (smart) {
    const plan = await aiPlan(s, keyword, location, n);
    const loc = location || plan.location || '';
    const companies = (plan.companies || []).filter((c) => c?.name).slice(0, n);
    // 1) verify AI-known companies through the search API (5 at a time)
    const aiLeads = [];
    for (let i = 0; i < companies.length; i += 5) {
      const batch = await Promise.all(companies.slice(i, i + 5).map((c) => resolveCompany(s, provider, { ...c, city: c.city || loc })));
      aiLeads.push(...batch);
    }
    // 2) run the AI's search queries through the search API for more
    const more = [];
    for (const q of (plan.queries || []).slice(0, 2)) {
      if (aiLeads.length + more.length >= n * 2) break;
      try {
        more.push(...(await runProvider(s, provider, q, q, n)));
      } catch {}
    }
    const leads = dedupe([...aiLeads, ...more], provider, n);
    return json({ leads, provider, query: keyword, smart: true, intent: plan.intent || '', queries: plan.queries || [], aiCount: aiLeads.length });
  }

  const q = location ? `${keyword} in ${location}` : keyword;
  const webQ = location ? `${keyword} ${location} contact` : `${keyword} contact`;
  const raw = await runProvider(s, provider, q, webQ, n);
  return json({ leads: dedupe(raw, provider, n), provider, query: q });
});
