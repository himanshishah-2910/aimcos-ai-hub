import { api, json, body } from '@/lib/server';
import { fetchPage, normalizeUrl, links, metaContent, titleOf, decodeEntities } from '@/lib/web';

export const maxDuration = 30;

const BAD_EMAIL = /(\.png|\.jpe?g|\.gif|\.svg|\.webp|\.css|\.js)$|example\.|sentry|wixpress|domain\.com|email\.com|yourname|@2x|godaddy|placeholder|test@/i;

function extractEmails(html) {
  const found = new Set();
  const text = decodeEntities(html).replace(/\s*\[at\]\s*|\s*\(at\)\s*/gi, '@').replace(/\s*\[dot\]\s*|\s*\(dot\)\s*/gi, '.');
  const re = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,10}/gi;
  let m;
  while ((m = re.exec(text))) {
    const e = m[0].toLowerCase().replace(/^[.]+|[.]+$/g, '');
    if (!BAD_EMAIL.test(e) && e.length < 80) found.add(e);
  }
  return [...found];
}

function extractPhones(html) {
  const out = new Set();
  const tel = /href=["']tel:([^"']+)["']/gi;
  let m;
  while ((m = tel.exec(html))) {
    const p = decodeURIComponent(m[1]).replace(/[^\d+]/g, '');
    if (p.replace(/\D/g, '').length >= 10) out.add(p);
  }
  const text = html.replace(/<[^>]+>/g, ' ');
  const re = /(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g;
  while ((m = re.exec(text)) && out.size < 4) out.add(m[0].replace(/[\s-]/g, ''));
  return [...out].slice(0, 3);
}

function socials(html, base) {
  const s = {};
  for (const l of links(html, base)) {
    const h = l.href;
    if (!s.linkedin && /linkedin\.com\/(company|in)\//i.test(h)) s.linkedin = h;
    if (!s.facebook && /facebook\.com\/(?!sharer)/i.test(h)) s.facebook = h;
    if (!s.instagram && /instagram\.com\//i.test(h)) s.instagram = h;
    if (!s.whatsapp && /(wa\.me|api\.whatsapp\.com)/i.test(h)) s.whatsapp = h;
  }
  return s;
}

export const POST = api(async (req) => {
  const { url } = await body(req);
  if (!url) return json({ emails: [], phones: [], socials: {} });
  const home = await fetchPage(normalizeUrl(url), 8000);
  if (!home) return json({ emails: [], phones: [], socials: {}, error: 'site not reachable' });
  let emails = extractEmails(home.html);
  let phones = extractPhones(home.html);
  const soc = socials(home.html, home.url);
  const description = metaContent(home.html, 'description') || metaContent(home.html, 'og:description');
  const title = titleOf(home.html);

  if (!emails.length || !phones.length) {
    const host = new URL(home.url).hostname;
    const contact = links(home.html, home.url).find((l) => {
      try {
        return new URL(l.href).hostname === host && /contact|reach|enquir|inquir/i.test(l.href + ' ' + l.text);
      } catch {
        return false;
      }
    });
    if (contact) {
      const p = await fetchPage(contact.href, 7000);
      if (p) {
        emails = [...new Set([...emails, ...extractEmails(p.html)])];
        phones = [...new Set([...phones, ...extractPhones(p.html)])].slice(0, 3);
        Object.assign(soc, { ...socials(p.html, p.url), ...soc });
      }
    }
  }
  // prefer emails on the company's own domain
  const host = new URL(home.url).hostname.replace(/^www\./, '');
  emails.sort((a, b) => (b.endsWith(host) ? 1 : 0) - (a.endsWith(host) ? 1 : 0));
  return json({ emails: emails.slice(0, 4), phones, socials: soc, description: description.slice(0, 300), title });
});
