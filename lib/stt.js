import { httpError } from './server';

export const STT_MODELS = ['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'whisper-1'];

export function sttModel(s) {
  return STT_MODELS.includes(s.stt_model) ? s.stt_model : 'gpt-4o-mini-transcribe';
}

function friendly(msg, model, status) {
  if (status === 401) return 'OpenAI rejected the API key — check it in Settings → AI Brain';
  if (/does not have access|not allowed|model_not_found|does not exist|permission/i.test(msg))
    return `${model} is not enabled for this API key. Open platform.openai.com → Settings → Project → Limits (Model usage) → allow ${model}, then test again.`;
  if (status === 429) return 'OpenAI: no credit left or too many requests — check Billing';
  return `OpenAI transcription: ${msg}`;
}

export async function transcribe(s, file, { model, prompt, filename = 'audio.webm' } = {}) {
  if (!s.openai_key) throw httpError('OpenAI API key missing — add it in Settings → AI Brain', 400);
  const m = model || sttModel(s);
  const fd = new FormData();
  fd.append('file', file, filename);
  fd.append('model', m);
  if (prompt) fd.append('prompt', m === 'whisper-1' ? prompt.slice(0, 800) : prompt);
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${s.openai_key.trim()}` },
    body: fd,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = httpError(friendly(d?.error?.message || r.statusText, m, r.status), r.status === 401 || r.status === 403 || r.status === 404 ? 400 : 502);
    e.code = r.status;
    throw e;
  }
  return String(d.text || '').trim();
}

// Make a short spoken test clip with OpenAI TTS (falls back to a tone)
export async function testClip(s) {
  try {
    const r = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.openai_key.trim()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: 'alloy', input: 'Hello, this is a test of the meeting recorder.', response_format: 'mp3' }),
    });
    if (r.ok) return { blob: new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }), name: 'test.mp3', spoken: true };
  } catch {}
  const sr = 16000;
  const n = sr;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 3000), 44 + i * 2);
  return { blob: new Blob([buf], { type: 'audio/wav' }), name: 'test.wav', spoken: false };
}
