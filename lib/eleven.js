import { httpError } from './server';

// ElevenLabs only — the voice IDs saved in Settings. No other voice is ever used.
export function voiceFor(s, lang) {
  if (lang === 'gu' && s.eleven_voice_id_gu) return s.eleven_voice_id_gu.trim();
  return (s.eleven_voice_id || '').trim();
}
export function modelFor(lang) {
  // Multilingual v2 keeps the voice character best for English & Hindi;
  // Gujarati is only supported by Eleven v3.
  return lang === 'gu' ? 'eleven_v3' : 'eleven_multilingual_v2';
}

export async function elevenSpeak(s, text, lang) {
  const key = (s.eleven_key || '').trim();
  if (!key) throw httpError('ElevenLabs API key is missing — add it in Settings → Voice');
  if (!key.startsWith('sk_'))
    throw httpError('The ElevenLabs API key looks wrong (it should start with sk_). You may have pasted the Voice ID in the key box.');
  const voice = voiceFor(s, lang);
  if (!voice) throw httpError('Voice ID is missing — add it in Settings → Voice');
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    // No voice_settings: the voice's own saved settings are used, so the character stays the same.
    body: JSON.stringify({ text, model_id: modelFor(lang) }),
  });
  if (!r.ok) {
    const t = await r.text();
    let msg = t.slice(0, 220);
    try {
      const j = JSON.parse(t);
      msg = j?.detail?.message || j?.detail?.status || msg;
    } catch {}
    throw httpError('ElevenLabs: ' + msg);
  }
  return r.arrayBuffer();
}

