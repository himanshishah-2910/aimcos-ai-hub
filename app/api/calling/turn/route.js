import { api, json, body } from '@/lib/server';
import { chat, langRule, cleanHistory } from '@/lib/ai';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { agent = {}, messages = [], lang = 'en' } = await body(req);
  const s = await ctx.settings();
  const system = `You are ${agent.name || 'Riya'}, a ${agent.role || 'customer support'} voice agent for ${agent.company || 'our company'}, speaking on a LIVE PHONE CALL.
Agent instructions:
${agent.prompt || 'Help the caller politely and collect their requirement, name and phone number.'}
${agent.goal ? `Call goal: ${agent.goal}` : ''}
Company knowledge (use only this for facts):
${(agent.knowledge || 'No extra knowledge given.').slice(0, 7000)}
${agent.website ? `Website: ${agent.website}` : ''}
Phone-call style rules:
- Sound like a real, friendly human on the phone: short turns (1-2 sentences, max 35 words), natural, warm, occasionally use light fillers.
- Ask only one question at a time and listen.
- Never make up prices, dates or facts that are not in the knowledge; offer that the team will call back with details.
- Do not say you are an AI unless the caller asks directly.
- If the caller says goodbye or the purpose is complete, say a warm goodbye and end your message with [END].
${langRule(lang)}`;
  const msgs = [{ role: 'system', content: system }, ...cleanHistory(messages, 30)];
  if (!messages.length) {
    if (agent.greeting && lang === (agent.greetingLang || 'en'))
      return json({ reply: agent.greeting, end: false });
    msgs.push({
      role: 'user',
      content: `(Call connected. Open the call with your greeting${agent.greeting ? ` — based on: "${agent.greeting}"` : ''}.)`,
    });
  }
  const m = await chat(s, msgs, { temperature: 0.7, max_tokens: 200 });
  let reply = m.content || '';
  const end = /\[END\]/i.test(reply);
  reply = reply.replace(/\[END\]/gi, '').trim();
  return json({ reply, end });
});
