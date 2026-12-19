import { rpc, httpError } from './server';

export const UUID = /^[0-9a-f-]{36}$/i;

export function checkId(id) {
  if (!UUID.test(String(id || ''))) throw httpError('Bad meeting id', 400);
  return id;
}

// Transcript segments (kind 't'), one per minute of audio, in order
export async function loadTranscript(token, meeting) {
  const out = [];
  let from = 0;
  for (;;) {
    const page = (await rpc('ah_mom_get', { t: token, m: meeting, k: 't', from_i: from, lim: 200 })) || [];
    out.push(...page);
    if (page.length < 200) break;
    from = page[page.length - 1].idx + 1;
  }
  return out;
}

export const SEG_SEC = 30;

export function stamp(idx, segSec = SEG_SEC) {
  const s = idx * segSec;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
}

export function transcriptText(segs) {
  return segs
    .filter((x) => x.data && x.data.trim())
    .map((x) => `[${stamp(x.idx)}] ${x.data.trim()}`)
    .join('\n');
}
