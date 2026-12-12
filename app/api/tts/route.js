import { api, body } from '@/lib/server';

export const maxDuration = 60;

async function eleven(s, text, lang, voice) {
  const v = voice || s.eleven_voice_id || 'EXAVITQu4vr4xnSDxMaL';
  const model = lang === 'gu' ? s.eleven_model_gu || 'eleven_v3' : s.eleven_model || 'eleven_multilingual_v2';
  const voice_settings =
    model === 'eleven_v3'
      ? { stability: 0.5, similarity_boost: 0.8 }
      : { stability: 0.4, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true };
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': s.eleven_key.trim(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: model, voice_settings }),
  });
  if (!r.ok) throw new Error('ElevenLabs: ' + (await r.text()).slice(0, 200));
  return r.arrayBuffer();
}

async function openaiTts(s, text, voice) {
  const r = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${s.openai_key.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice: voice || s.openai_voice || 'nova',
      input: text,
      instructions:
        'Speak warmly and expressively like a friendly human professional, with natural emotion. Use the accent natural to the language of the text (Indian English, Hindi or Gujarati).',
      response_format: 'mp3',
    }),
  });
  if (!r.ok) throw new Error('OpenAI TTS: ' + (await r.text()).slice(0, 200));
  return r.arrayBuffer();
}

export const POST = api(async (req, ctx) => {
  const { text = '', lang = 'en', voice, provider: forced } = await body(req);
  const clean = String(text).replace(/[*#_`>]/g, '').slice(0, 2500).trim();
  if (!clean) return new Response(null, { status: 204 });
  const s = await ctx.settings();
  const provider = forced || s.tts_provider || (s.eleven_key ? 'elevenlabs' : s.openai_key ? 'openai' : 'browser');
  const order = [];
  if (provider === 'elevenlabs') order.push('elevenlabs', 'openai');
  else if (provider === 'openai') order.push('openai', 'elevenlabs');
  const errors = [];
  for (const p of order) {
    try {
      if (p === 'elevenlabs' && s.eleven_key) {
        const buf = await eleven(s, clean, lang, voice?.eleven);
        return new Response(buf, { headers: { 'Content-Type': 'audio/mpeg', 'x-tts': 'elevenlabs' } });
      }
      if (p === 'openai' && s.openai_key) {
        const buf = await openaiTts(s, clean, voice?.openai);
        return new Response(buf, { headers: { 'Content-Type': 'audio/mpeg', 'x-tts': 'openai' } });
      }
    } catch (e) {
      errors.push(e.message);
    }
  }
  return new Response(null, {
    status: 204,
    headers: { 'x-tts-error': encodeURIComponent(errors.join(' | ').slice(0, 300)) },
  });
});
