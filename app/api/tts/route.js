import { api, body, json } from '@/lib/server';
import { detectLangFromText } from '@/lib/lang';
import { elevenSpeak } from '@/lib/eleven';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { text = '' } = await body(req);
  const clean = String(text).replace(/[*#_`>]/g, '').slice(0, 2500).trim();
  if (!clean) return new Response(null, { status: 204 });
  const s = await ctx.settings();
  const lang = detectLangFromText(clean);
  try {
    const buf = await elevenSpeak(s, clean, lang);
    return new Response(buf, { headers: { 'Content-Type': 'audio/mpeg', 'x-tts-lang': lang } });
  } catch (e) {
    return json({ error: e.message }, 502);
  }
});
