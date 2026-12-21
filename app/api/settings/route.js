import { api, rpc, json, body } from '@/lib/server';

export const dynamic = 'force-dynamic';

const SECRET_KEYS = ['openai_key', 'eleven_key', 'gmail_pass', 'serper_key', 'brave_key', 'buffer_key'];
const PLAIN_KEYS = [
  'stt_model',
  'stt_provider',
  'mom_model',
  'openai_model',
  'eleven_voice_id',
  'eleven_voice_id_gu',
  'voice_speed',
  'gmail_user',
  'sender_name',
  'signature',
  'search_provider',
  'company_name',
];

function mask(v) {
  if (!v) return '';
  const t = String(v).replace(/\s+/g, '');
  return '••••••••' + t.slice(-4);
}

export const GET = api(async (req, ctx) => {
  const s = await ctx.settings();
  const values = {};
  for (const k of PLAIN_KEYS) values[k] = s[k] || '';
  const secrets = {};
  for (const k of SECRET_KEYS) secrets[k] = mask(s[k]);
  return json({ values, secrets });
});

export const POST = api(async (req, ctx) => {
  const { values = {} } = await body(req);
  const out = {};
  for (const k of PLAIN_KEYS) if (k in values) out[k] = String(values[k] ?? '').trim();
  for (const k of SECRET_KEYS) {
    if (!(k in values)) continue;
    const v = String(values[k] ?? '').trim();
    if (k === 'eleven_key' && v && v !== '__clear__' && !v.startsWith('sk_'))
      return json({ error: 'That is not an ElevenLabs API key — it must start with sk_ (the Voice ID goes in the Voice ID box).' }, 400);
    if (v === '__clear__') out[k] = '';
    else if (v) out[k] = v;
  }
  await rpc('ah_set_settings', { t: ctx.token, s: out });
  return json({ ok: true, saved: Object.keys(out) });
});
