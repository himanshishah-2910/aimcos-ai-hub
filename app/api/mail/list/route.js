import { api, json } from '@/lib/server';
import { listEmails } from '@/lib/mail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = api(async (req, ctx) => {
  const q = new URL(req.url).searchParams;
  const s = await ctx.settings();
  const items = await listEmails(s, {
    folder: q.get('folder') === 'sent' ? 'sent' : 'inbox',
    limit: Number(q.get('limit') || 30),
    query: q.get('q') || undefined,
  });
  return json({ items, account: s.gmail_user });
});
