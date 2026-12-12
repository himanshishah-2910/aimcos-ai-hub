import { cookies } from 'next/headers';
import { api, rpc, json, COOKIE } from '@/lib/server';

export const POST = api(
  async (req, ctx) => {
    if (ctx.token) await rpc('ah_logout', { t: ctx.token }).catch(() => {});
    const c = await cookies();
    c.delete(COOKIE);
    return json({ ok: true });
  },
  { auth: false }
);
