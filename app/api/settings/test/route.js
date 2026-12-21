import { api, json, body } from '@/lib/server';
import { chat } from '@/lib/ai';
import { testGmail } from '@/lib/mail';
import { elevenSpeak } from '@/lib/eleven';
import { bufferOverview } from '@/lib/buffer';
import { transcribe, testClip, sttModel, sttProvider, transcribeEleven } from '@/lib/stt';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { what } = await body(req);
  const s = await ctx.settings();
  try {
    if (what === 'openai') {
      const m = await chat(s, [{ role: 'user', content: 'Reply with exactly: AIMCOS AI is online' }], { max_tokens: 20 });
      return json({ ok: true, message: `Connected ✓ (${s.openai_model || 'gpt-4o-mini'}): ${m.content}` });
    }
    if (what === 'stt' && sttProvider(s) === 'eleven') {
      const audio = await elevenSpeak(s, 'Hello, this is a test of the meeting recorder.', 'en');
      const text = await transcribeEleven(s, new Blob([audio], { type: 'audio/mpeg' }), { filename: 'test.mp3', diarize: false });
      return json({ ok: true, message: `Transcription works ✓ — ElevenLabs Scribe heard: “${text || '(nothing)'}”` });
    }
    if (what === 'stt') {
      if (!s.openai_key) return json({ ok: false, message: 'Save your OpenAI API key first' });
      const clip = await testClip(s);
      const model = sttModel(s);
      const text = await transcribe(s, clip.blob, { model, filename: clip.name });
      return json({ ok: true, message: `Transcription works ✓ — ${model}${clip.spoken ? ` heard: “${text || '(nothing)'}”` : ' accepted the test audio'}` });
    }
    if (what === 'gmail') {
      const r = await testGmail(s);
      return json({ ok: true, message: `Gmail connected ✓ — ${r.messages} mails in inbox, ${r.unseen} unread` });
    }
    if (what === 'buffer') {
      const o = await bufferOverview(s);
      const names = o.channels.map((c) => `${c.service} (${c.displayName || c.name})${c.isDisconnected ? ' ⚠ disconnected' : ''}`).join(', ');
      return json({ ok: true, message: `Buffer connected ✓ — ${o.account.email}, ${o.channels.length} channels: ${names}` });
    }
    if (what === 'voice') {
      return json(await checkVoice(s));
    }
    if (what === 'serper') {
      if (!s.serper_key) return json({ ok: false, message: 'Serper key not saved' });
      const r = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': s.serper_key.trim(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: 'AIMCOS Vadodara', num: 10 }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return json({ ok: false, message: `Serper: ${d.message || r.statusText}` });
      return json({ ok: true, message: `Serper connected ✓ — ${d.organic?.length || 0} results returned` });
    }
    if (what === 'brave') {
      if (!s.brave_key) return json({ ok: false, message: 'Brave key not saved' });
      const r = await fetch('https://api.search.brave.com/res/v1/web/search?q=AIMCOS&count=5', {
        headers: { 'X-Subscription-Token': s.brave_key.trim(), Accept: 'application/json' },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return json({ ok: false, message: `Brave: ${d?.error?.detail || r.statusText}` });
      return json({ ok: true, message: `Brave connected ✓ — ${d.web?.results?.length || 0} results returned` });
    }
    return json({ ok: false, message: 'Unknown test' });
  } catch (e) {
    return json({ ok: false, message: e.message });
  }
});

const NAMES = { en: 'English', hi: 'Hindi', gu: 'Gujarati' };
const SAMPLE = {
  en: 'Hello, this is a quick voice test.',
  hi: 'नमस्ते, यह एक छोटा सा वॉइस टेस्ट है।',
  gu: 'નમસ્તે, આ એક નાનો વોઇસ ટેસ્ટ છે.',
};

async function voiceInfo(key, id) {
  const r = await fetch(`https://api.elevenlabs.io/v1/voices/${id}`, { headers: { 'xi-api-key': key } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.detail?.message || `Voice ID ${id} not found in your ElevenLabs account`);
  return d;
}

async function checkVoice(s) {
  const key = (s.eleven_key || '').trim();
  if (!key) return { ok: false, message: 'ElevenLabs API key is not saved.' };
  if (!key.startsWith('sk_'))
    return { ok: false, message: 'The API key box does not hold an ElevenLabs API key (it must start with sk_). It looks like the Voice ID was pasted there. Get the key from elevenlabs.io → Settings → API Keys.' };
  const mainId = (s.eleven_voice_id || '').trim();
  if (!mainId) return { ok: false, message: 'Voice ID is not saved.' };
  const guId = (s.eleven_voice_id_gu || '').trim();
  const rows = [];
  const infos = {};
  for (const id of [...new Set([mainId, guId].filter(Boolean))]) {
    try {
      infos[id] = await voiceInfo(key, id);
    } catch (e) {
      return { ok: false, message: e.message };
    }
  }
  for (const lang of ['en', 'hi', 'gu']) {
    const id = lang === 'gu' && guId ? guId : mainId;
    const v = infos[id];
    const verified = (v.verified_languages || []).map((x) => String(x.language || '').toLowerCase());
    const label = String(v.labels?.language || '').toLowerCase();
    const native = verified.includes(lang) || label === lang || (lang === 'hi' && /hindi/.test(label));
    let works = false;
    let err = '';
    try {
      await elevenSpeak({ ...s }, SAMPLE[lang], lang);
      works = true;
    } catch (e) {
      err = e.message;
    }
    let status;
    let note;
    if (!works) {
      status = 'no';
      note = `Does not work: ${err}`;
    } else if (native) {
      status = 'yes';
      note = 'Supported — this voice is made for this language';
    } else if (lang === 'en') {
      status = 'yes';
      note = 'Works (English is supported by every voice)';
    } else {
      status = 'warn';
      note =
        lang === 'gu'
          ? 'Speaks, but this voice is not trained for Gujarati — it may sound like a Hindi/foreign accent. Add a Gujarati voice ID for best results.'
          : 'Speaks, but this voice is not trained for Hindi — accent may not be natural.';
    }
    rows.push({ lang, language: NAMES[lang], voice: v.name, voice_id: id, status, note });
  }
  const main = infos[mainId];
  const desc = [main.labels?.gender, main.labels?.accent, main.labels?.language && `lang: ${main.labels.language}`]
    .filter(Boolean)
    .join(', ');
  const ok = rows.every((r) => r.status !== 'no');
  return {
    ok,
    message: `Voice "${main.name}"${desc ? ` (${desc})` : ''} — ${ok ? 'connected ✓' : 'problem found'}`,
    rows,
  };
}
