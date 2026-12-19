import { api, rpc, json, body, httpError } from '@/lib/server';
import { chat } from '@/lib/ai';
import { checkId, loadTranscript, stamp } from '@/lib/mom';

export const maxDuration = 120;

// AI re-writes the raw transcript into a readable one with likely speaker labels (stored as kind 'c')
export const POST = api(async (req, ctx) => {
  const { meeting, info = {} } = await body(req);
  checkId(meeting);
  const s = await ctx.settings();
  const segs = (await loadTranscript(ctx.token, meeting)).filter((x) => x.data && x.data.trim());
  if (!segs.length) throw httpError('No transcript yet', 400);
  const us = s.company_name || 'AIMCOS';
  const batches = [];
  for (let i = 0; i < segs.length; i += 6) batches.push(segs.slice(i, i + 6));
  const sys = `Clean up a raw meeting transcript chunk. Keep the original language(s) and meaning; fix obvious recognition errors, remove filler and repeated words, add punctuation.
Split into turns and label each turn "Client:" or "${us}:" when it is clear from the content, otherwise "Speaker:". Keep the [mm:ss] time marks at the start of each minute.
Meeting context: ${info.context || '-'}; with: ${info.client || '-'}. Output plain text only.`;
  const out = await Promise.all(
    batches.map((b) =>
      chat(s, [{ role: 'system', content: sys }, { role: 'user', content: b.map((x) => `[${stamp(x.idx)}] ${x.data.trim()}`).join('\n') }], { temperature: 0.2, max_tokens: 4000 }).then((m) => m.content || '')
    )
  );
  await rpc('ah_mom_delete', { t: ctx.token, m: meeting, k: 'c' });
  await Promise.all(out.map((txt, i) => rpc('ah_mom_put', { t: ctx.token, m: meeting, k: 'c', i, mt: 'text/plain', d: txt || ' ' })));
  return json({ text: out.join('\n\n') });
});
