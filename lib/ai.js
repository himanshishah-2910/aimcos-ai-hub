import { httpError } from './server';

export const LANG_NAMES = { en: 'English', hi: 'Hindi', gu: 'Gujarati' };

export function langRule(lang = 'auto') {
  const now = LANG_NAMES[lang];
  return (
    'LANGUAGE: The user may speak English, Hindi or Gujarati and can switch at any time. ' +
    (now ? `Their latest message is in ${now}. ` : '') +
    'Always reply in the SAME language as the user\'s latest message — Hindi in Devanagari script, Gujarati in Gujarati script, English in English. Common English business words are fine. ' +
    'If there is no user message yet, speak English. ' +
    'Your words are read aloud by a voice engine, so never use markdown, bullet symbols, asterisks, emojis or read URLs letter by letter. Sound warm, human and expressive. ' +
    'KEEP IT SHORT AND SWEET: normally 1-2 short sentences (about 25 words), no long introductions or repeating the question back. Give more detail only if the user asks for it. ' +
    'The user can interrupt you while you speak. If your last message was interrupted, do not repeat it — respond to what the user just said.'
  );
}

export async function chat(s, messages, { tools, json = false, temperature = 0.6, max_tokens = 900 } = {}) {
  if (!s.openai_key) throw httpError('OpenAI API key missing — add it in Settings → AI Brain', 400);
  const payload = {
    model: s.openai_model || 'gpt-4o-mini',
    messages,
    temperature,
    max_tokens,
  };
  if (tools) payload.tools = tools;
  if (json) payload.response_format = { type: 'json_object' };
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${s.openai_key.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw httpError(`OpenAI: ${data?.error?.message || r.statusText}`, 502);
  return data.choices[0].message;
}

export async function chatJSON(s, system, user, opts = {}) {
  const m = await chat(
    s,
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    { json: true, temperature: 0.4, max_tokens: 2500, ...opts }
  );
  try {
    return JSON.parse(m.content);
  } catch {
    throw httpError('AI returned an unreadable answer, please try again', 502);
  }
}

export function cleanHistory(messages = [], max = 16) {
  return messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-max)
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) + (m.interrupted ? ' … [the user interrupted me here]' : '') }));
}
