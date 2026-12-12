import { api, json, body } from '@/lib/server';
import { chatJSON, LANG_NAMES } from '@/lib/ai';

export const maxDuration = 60;

const PURPOSE = {
  registration: 'Confirm the registration, share event date/time/venue, what to bring, and that we look forward to seeing them.',
  attended: 'Thank them for attending, recap 2-3 key takeaways in general terms, and share the attached brochure / next step.',
  followup1: 'Friendly follow-up a few days after the event: ask if they have questions, offer a short call or demo.',
  followup2: 'Second follow-up: share one useful idea or case example relevant to the event topic, gentle call to action.',
  followup3: 'Final follow-up: short and polite, last invitation to connect, easy way to reply.',
};

export const POST = api(async (req, ctx) => {
  const { event = {}, stage = 'attended', notes = '', lang = 'en' } = await body(req);
  const s = await ctx.settings();
  const d = await chatJSON(
    s,
    'You write warm, professional event emails for an Indian business. Plain text, short paragraphs, no fake facts. Return only JSON.',
    `Write an email in ${LANG_NAMES[lang] || 'English'} from ${s.sender_name || 'the team'} at ${s.company_name || 'AIMCOS'}.
Event: ${event.name || ''}${event.date ? `, date: ${event.date}` : ''}${event.venue ? `, venue: ${event.venue}` : ''}${event.description ? `. About: ${event.description}` : ''}
Purpose: ${PURPOSE[stage] || PURPOSE.attended}
Extra notes from the organiser: ${notes || 'none'}
Rules: 80-150 words, start with "Dear {{name}},", use {{event}} for the event name at least once, one clear call to action, end with the sender name and company.
JSON: {"subject":"...","body":"..."}`
  );
  return json({ subject: d.subject || '', body: d.body || '' });
});
