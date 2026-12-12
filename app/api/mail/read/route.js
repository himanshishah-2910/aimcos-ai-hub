import { api, json } from '@/lib/server';
import { readEmail } from '@/lib/mail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = api(async (req, ctx) => {
  const q = new URL(req.url).searchParams;
  const s = await ctx.settings();
  const email = await readEmail(s, { uid: q.get('uid'), folder: q.get('folder') === 'sent' ? 'sent' : 'inbox' });
  return json({ email });
});
