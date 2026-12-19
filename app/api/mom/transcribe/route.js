import { api, rpc, json, httpError } from '@/lib/server';
import { checkId } from '@/lib/mom';
import { transcribe, sttModel } from '@/lib/stt';

export const maxDuration = 60;

// Transcribes one 30-second segment and stores only the text (kind 't'). The audio is not kept.
export const POST = api(async (req, ctx) => {
  const fd = await req.formData();
  const meeting = checkId(fd.get('meeting'));
  const idx = parseInt(fd.get('idx'), 10);
  const file = fd.get('file');
  if (!Number.isInteger(idx) || idx < 0 || !file || typeof file === 'string') throw httpError('Bad segment', 400);
  const s = await ctx.settings();
  let text = '';
  if (file.size > 1500) {
    const prompt = [
      'Business meeting recording. Speakers may use English, Hindi and Gujarati, often mixed. Write each language in its own script.',
      fd.get('context') ? `Topic: ${String(fd.get('context')).slice(0, 300)}` : '',
      fd.get('prev') ? `Previous words: ${String(fd.get('prev')).slice(-300)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const model = sttModel(s);
    try {
      text = await transcribe(s, file, { model, prompt, filename: 'segment.webm' });
    } catch (e) {
      // only fall back when the chosen model is unavailable; keep the error visible otherwise
      if (model === 'whisper-1' || ![400, 403, 404].includes(e.code)) throw e;
      try {
        text = await transcribe(s, file, { model: 'whisper-1', prompt, filename: 'segment.webm' });
      } catch {
        throw e;
      }
    }
  }
  await rpc('ah_mom_put', { t: ctx.token, m: meeting, k: 't', i: idx, mt: 'text/plain', d: text || ' ' });
  return json({ text });
});
