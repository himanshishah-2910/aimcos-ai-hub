import { api, json, body } from '@/lib/server';
import { chat } from '@/lib/ai';
import { testGmail } from '@/lib/mail';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { what } = await body(req);
  const s = await ctx.settings();
  try {
    if (what === 'openai') {
      const m = await chat(s, [{ role: 'user', content: 'Reply with exactly: AIMCOS AI is online' }], { max_tokens: 20 });
      return json({ ok: true, message: `Connected ✓ (${s.openai_model || 'gpt-4o-mini'}): ${m.content}` });
    }
    if (what === 'gmail') {
      const r = await testGmail(s);
      return json({ ok: true, message: `Gmail connected ✓ — ${r.messages} mails in inbox, ${r.unseen} unread` });
    }
    if (what === 'eleven') {
      if (!s.eleven_key) return json({ ok: false, message: 'ElevenLabs key not saved' });
      const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
        headers: { 'xi-api-key': s.eleven_key.trim() },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        // keys limited to TTS only cannot read subscription — try a tiny TTS call
        const t = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${s.eleven_voice_id || 'EXAVITQu4vr4xnSDxMaL'}`,
          {
            method: 'POST',
            headers: { 'xi-api-key': s.eleven_key.trim(), 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: 'Hi', model_id: s.eleven_model || 'eleven_multilingual_v2' }),
          }
        );
        if (t.ok) return json({ ok: true, message: 'ElevenLabs connected ✓ (voice works)' });
        return json({ ok: false, message: `ElevenLabs: ${d?.detail?.message || (await t.text()).slice(0, 160)}` });
      }
      const left = (d.character_limit || 0) - (d.character_count || 0);
      return json({ ok: true, message: `ElevenLabs connected ✓ — plan: ${d.tier}, characters left: ${left}` });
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
