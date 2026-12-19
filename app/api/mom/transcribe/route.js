import { api, rpc, json, httpError } from '@/lib/server';
import { checkId } from '@/lib/mom';

export const maxDuration = 60;

async function transcribe(key, file, model, prompt) {
  const fd = new FormData();
  fd.append('file', file, 'segment.webm');
  fd.append('model', model);
  if (prompt) fd.append('prompt', prompt);
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: fd,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = httpError(`OpenAI transcription: ${d?.error?.message || r.statusText}`, r.status === 401 ? 400 : 502);
    e.code = r.status;
    throw e;
  }
  return String(d.text || '').trim();
}

// Transcribes one ~1 minute segment and stores the text (kind 't')
export const POST = api(async (req, ctx) => {
  const fd = await req.formData();
  const meeting = checkId(fd.get('meeting'));
  const idx = parseInt(fd.get('idx'), 10);
  const file = fd.get('file');
  if (!Number.isInteger(idx) || idx < 0 || !file || typeof file === 'string') throw httpError('Bad segment', 400);
  const s = await ctx.settings();
  if (!s.openai_key) throw httpError('OpenAI API key missing — add it in Settings → AI Brain', 400);
  const key = s.openai_key.trim();
  let text = '';
  if (file.size > 1500) {
    const prompt = [
      'Business meeting recording. Speakers may use English, Hindi and Gujarati, often mixed. Write each language in its own script.',
      fd.get('context') ? `Topic: ${String(fd.get('context')).slice(0, 300)}` : '',
      fd.get('prev') ? `Previous words: ${String(fd.get('prev')).slice(-300)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      text = await transcribe(key, file, 'gpt-4o-mini-transcribe', prompt);
    } catch (e) {
      if (e.code === 401 || e.code === 429) throw e;
      text = await transcribe(key, file, 'whisper-1', prompt.slice(0, 800));
    }
  }
  await rpc('ah_mom_put', { t: ctx.token, m: meeting, k: 't', i: idx, mt: 'text/plain', d: text || ' ' });
  return json({ text });
});
