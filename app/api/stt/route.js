import { api, json } from '@/lib/server';
import { normalizeLang } from '@/lib/lang';

export const maxDuration = 60;

// Speech-to-text with automatic language detection (ElevenLabs Scribe)
export const POST = api(async (req, ctx) => {
  const s = await ctx.settings();
  const key = (s.eleven_key || '').trim();
  if (!key || !key.startsWith('sk_'))
    return json({ error: 'ElevenLabs API key missing or wrong — add it in Settings → Voice' }, 400);
  const form = await req.formData();
  const audio = form.get('audio');
  const from = Math.max(0, parseFloat(form.get('from') || '0') || 0);
  if (!audio || typeof audio === 'string') return json({ error: 'No audio received' }, 400);

  const send = async (model) => {
    const fd = new FormData();
    fd.append('file', audio, 'speech.webm');
    fd.append('model_id', model);
    fd.append('tag_audio_events', 'false');
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: { 'xi-api-key': key },
      body: fd,
    });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, d };
  };
  let { ok, d } = await send('scribe_v2');
  if (!ok && JSON.stringify(d).toLowerCase().includes('model')) ({ ok, d } = await send('scribe_v1'));
  if (!ok) return json({ error: 'Speech-to-text: ' + (d?.detail?.message || JSON.stringify(d).slice(0, 200)) }, 502);
  let raw = d.text || '';
  // drop words spoken before the person started (the agent's own voice picked up by the mic)
  if (from > 0.2 && Array.isArray(d.words) && d.words.length) {
    raw = d.words.filter((w) => (w.start ?? 0) >= from).map((w) => w.text).join('');
  }
  const text = String(raw).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  return json({ text, lang: normalizeLang(d.language_code, text), raw_lang: d.language_code || '' });
});
