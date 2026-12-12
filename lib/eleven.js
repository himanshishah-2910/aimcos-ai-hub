import { httpError } from './server';

// ElevenLabs only — the voice IDs saved in Settings. No other voice is ever used.
export function voiceFor(s, lang) {
  if (lang === 'gu' && s.eleven_voice_id_gu) return s.eleven_voice_id_gu.trim();
  return (s.eleven_voice_id || '').trim();
}

// Gujarati is only supported by Eleven v3.
// English/Hindi: Flash v2.5 (fastest reply, default) or Multilingual v2 (best quality).
export function modelFor(lang, s = {}) {
  if (lang === 'gu') return 'eleven_v3';
  return s.voice_speed === 'quality' ? 'eleven_multilingual_v2' : 'eleven_flash_v2_5';
}

function checkKey(s, lang) {
  const key = (s.eleven_key || '').trim();
  if (!key) throw httpError('ElevenLabs API key is missing — add it in Settings → Voice');
  if (!key.startsWith('sk_'))
    throw httpError('The ElevenLabs API key looks wrong (it should start with sk_). You may have pasted the Voice ID in the key box.');
  const voice = voiceFor(s, lang);
  if (!voice) throw httpError('Voice ID is missing — add it in Settings → Voice');
  return { key, voice };
}

async function errorText(r) {
  const t = await r.text();
  let msg = t.slice(0, 220);
  try {
    const j = JSON.parse(t);
    msg = j?.detail?.message || j?.detail?.status || msg;
  } catch {}
  return 'ElevenLabs: ' + msg;
}

// Full clip (used by the voice checker)
export async function elevenSpeak(s, text, lang) {
  const { key, voice } = checkKey(s, lang);
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    // No voice_settings: the voice's own saved settings are used, so the character stays the same.
    body: JSON.stringify({ text, model_id: modelFor(lang, s) }),
  });
  if (!r.ok) throw httpError(await errorText(r));
  return r.arrayBuffer();
}

// Streaming: audio starts playing while the rest is still being generated
export async function elevenStream(s, text, lang) {
  const { key, voice } = checkKey(s, lang);
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/stream?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: modelFor(lang, s) }),
  });
  if (!r.ok) throw httpError(await errorText(r));
  return r.body;
}
