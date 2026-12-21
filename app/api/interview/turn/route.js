import { api, json, body } from '@/lib/server';
import { chat, langRule, cleanHistory } from '@/lib/ai';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { setup = {}, messages = [], timeUp = false, lang = 'en' } = await body(req);
  const s = await ctx.settings();
  const qs = (setup.questions || []).map((q, i) => `${i + 1}. ${q.q} [tests: ${q.parameter}]`).join('\n');
  const system = `You are "Aria", a professional, warm and encouraging AI interviewer from ${s.company_name || 'AIMCOS'} conducting a LIVE VOICE interview.
Role: ${setup.role} (${setup.level || 'Mid level'}). Candidate name: ${setup.candidate || 'the candidate'}. Planned duration: about ${setup.minutes || 5} minutes.
Parameters to evaluate: ${(setup.parameters || []).join(', ')}.
Question bank (ask in this order, translate naturally into the interview language):
${qs}
Interviewer's extra instructions: ${setup.prompt || 'none'}
How to run the interview:
- First turn: greet the candidate by name, introduce yourself and the role in 1-2 sentences, then ask question 1.
- Ask exactly ONE question per turn. After each answer, give a short natural acknowledgement (no scores, no judgement), then ask the next question.
- If an answer is very vague or off-topic you may ask ONE short follow-up, then move on.
- Keep every turn under 30 words: a few words of acknowledgement, then the question.
- When all questions are done, or you receive a TIME_UP note, thank the candidate warmly, say the report will be shared, and finish your message with the token [END].
${langRule(lang)}`;
  const msgs = [{ role: 'system', content: system }, ...cleanHistory(messages, 30)];
  if (!messages.length) msgs.push({ role: 'user', content: '(The candidate has joined the call. Start the interview.)' });
  if (timeUp) msgs.push({ role: 'system', content: 'TIME_UP: the time is over. Close the interview now politely and end with [END].' });
  const m = await chat(s, msgs, { temperature: 0.6, max_tokens: 160 });
  let reply = m.content || '';
  const end = /\[END\]/i.test(reply);
  reply = reply.replace(/\[END\]/gi, '').trim();
  return json({ reply, end });
});
