import { api, json, body } from '@/lib/server';
import { chatJSON } from '@/lib/ai';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { agent = {}, messages = [] } = await body(req);
  const s = await ctx.settings();
  if (!messages.length) return json({ error: 'No conversation yet' }, 400);
  const transcript = messages.map((m) => `${m.role === 'assistant' ? 'Agent' : 'Caller'}: ${m.content}`).join('\n');
  const summary = await chatJSON(
    s,
    'You analyse sales and support phone calls. Write in English. Return only JSON.',
    `Agent: ${agent.name} (${agent.role}) for ${agent.company}.
Transcript:
${transcript}
Return JSON: {"summary":"2-3 sentences","caller_need":"...","outcome":"Interested | Appointment booked | Information given | Not interested | Follow-up needed | Other","sentiment":"Positive | Neutral | Negative","captured_details":{"name":"","phone":"","email":"","other":""},"next_steps":["..."],"agent_score":1-10}`
  );
  return json({ summary });
});
