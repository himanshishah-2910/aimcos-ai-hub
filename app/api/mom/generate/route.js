import { api, json, body, httpError } from '@/lib/server';
import { chatJSON, LANG_NAMES } from '@/lib/ai';
import { checkId, loadTranscript, transcriptText } from '@/lib/mom';

export const maxDuration = 120;

export const POST = api(async (req, ctx) => {
  const { meeting, info = {}, instructions = '', lang = 'en' } = await body(req);
  checkId(meeting);
  const s = await ctx.settings();
  const segs = await loadTranscript(ctx.token, meeting);
  let text = transcriptText(segs);
  if (text.replace(/\[[\d:]+\]/g, '').trim().length < 20) throw httpError('No speech was found in this recording yet — nothing to summarise', 400);
  if (text.length > 400000) text = text.slice(0, 400000);
  const us = s.company_name || 'AIMCOS';
  const system = `You write professional Minutes of Meeting (MoM) for ${us} from a meeting transcript.
The transcript comes from one microphone: it has NO speaker names. Work out from the content who is the CLIENT / other party and who is "us" (${us}${s.sender_name ? `, e.g. ${s.sender_name}` : ''}). If unsure, say so rather than invent.
Only use what is in the transcript and the context. Never invent numbers, prices, dates or promises. Keep it crisp and business-like.
Write everything in ${LANG_NAMES[lang] || 'English'}.
Return JSON exactly like:
{
 "title": "short meeting title",
 "summary": "4-6 sentence summary of the whole meeting",
 "purpose": "one line: why the meeting happened",
 "participants": ["names or roles mentioned"],
 "discussion": [{"topic": "...", "points": ["..."]}],
 "analysis": {"needs": ["..."], "interests": ["..."], "concerns": ["..."], "expectations": ["..."]},
 "client_points": ["what the client said / asked / wanted"],
 "our_points": ["what ${us} said / offered / committed"],
 "storyline": [{"phase": "short name, e.g. Opening / Demo / Concerns / Pricing / Close", "from_min": 0, "to_min": 8, "text": "1-2 sentences: what happened in this part and how the mood moved"}],
 "direction": "2-3 sentences: which direction the conversation went, how the client's expectations compare with what we offered, and the overall outcome",
 "decisions": ["..."],
 "action_items": [{"task": "...", "owner": "Client | ${us} | name", "due": "date or empty"}],
 "open_questions": ["..."],
 "next_meeting": "date/time if agreed, else empty",
 "sentiment": "Positive | Neutral | Negative",
 "sentiment_reason": "one line"
}
The storyline tells the meeting as a short story in time order (3-7 phases), using the [mm:ss] time marks for from_min / to_min.
Use empty arrays when something was not discussed.`;
  const user = `Meeting details:
Title: ${info.title || '-'}
With: ${info.client || '-'}
Context / what it is about: ${info.context || '-'}
Date: ${info.date || '-'}
${instructions ? `Extra instructions from the user (follow them): ${instructions}\n` : ''}
Transcript ([mm:ss] = time into the meeting):
${text}`;
  const mom = await chatJSON(s, system, user, { temperature: 0.3, max_tokens: 4000 });
  return json({ mom, minutes: Math.round((segs.length * 30) / 60), generated_at: new Date().toISOString() });
});
