import { api, rpc, json } from '@/lib/server';

export const dynamic = 'force-dynamic';

export const GET = api(async (req, ctx) => {
  const user = await rpc('ah_me', { t: ctx.token });
  if (!user) return json({ error: 'Please login' }, 401);
  const s = await ctx.settings();
  return json({
    user,
    ready: {
      ai: !!s.openai_key,
      voice: !!(s.eleven_key && s.eleven_key.trim().startsWith('sk_') && s.eleven_voice_id),
      gmail: !!(s.gmail_user && s.gmail_pass),
      search: true,
      buffer: !!s.buffer_key,
      searchKey: !!(s.serper_key || s.brave_key),
    },
  });
});
