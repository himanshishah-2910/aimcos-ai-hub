import { api, body, json } from '@/lib/server';
import { detectLangFromText } from '@/lib/lang';
import { elevenStream } from '@/lib/eleven';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function clean(t) {
  return String(t || '').replace(/[*#_`>]/g, '').slice(0, 2500).trim();
}

async function streamResponse(ctx, text) {
  if (!text) return new Response(null, { status: 204 });
  const s = await ctx.settings();
  const lang = detectLangFromText(text);
  try {
    const stream = await elevenStream(s, text, lang);
    return new Response(stream, {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'x-tts-lang': lang },
    });
  } catch (e) {
    return json({ error: e.message }, 502);
  }
}

// GET /api/tts?t=... — used by the <audio> player so playback starts on the first bytes
export const GET = api(async (req, ctx) => streamResponse(ctx, clean(new URL(req.url).searchParams.get('t'))));

export const POST = api(async (req, ctx) => {
  const { text = '' } = await body(req);
  return streamResponse(ctx, clean(text));
});
