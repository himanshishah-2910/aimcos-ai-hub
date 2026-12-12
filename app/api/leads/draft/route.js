import { api, json, body } from '@/lib/server';
import { chatJSON, LANG_NAMES } from '@/lib/ai';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { offer, keyword, tone = 'Professional & friendly', lang = 'en' } = await body(req);
  if (!offer) return json({ error: 'Write in one line what you want to offer' }, 400);
  const s = await ctx.settings();
  const d = await chatJSON(
    s,
    'You write short, high-converting B2B cold emails that feel personal and human, never spammy. Return only JSON.',
    `Write a cold outreach email in ${LANG_NAMES[lang] || 'English'}.
Sender: ${s.sender_name || 'Team'} from ${s.company_name || 'AIMCOS (AI Implementation & Consultancy Services, Vadodara)'}.
Prospects are companies found for: "${keyword || 'businesses'}".
What we offer: ${offer}
Tone: ${tone}.
Rules: 90-140 words, use the placeholder {{company}} for the prospect's company name (at least once, e.g. "Dear {{company}} Team"), one clear call to action (a short call or demo), no fake claims, plain text, end with the sender's name and company.
JSON: {"subject":"...","body":"..."}`
  );
  return json({ subject: d.subject || '', body: d.body || '' });
});
