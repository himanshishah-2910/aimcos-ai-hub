import { cookies } from 'next/headers';
import { api, rpc, json, body, COOKIE } from '@/lib/server';

export const POST = api(
  async (req) => {
    const { username, password } = await body(req);
    const token = await rpc('ah_login', { u: String(username || '').trim(), p: String(password || '') });
    if (!token) return json({ error: 'Wrong login ID or password' }, 401);
    const c = await cookies();
    c.set(COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
    return json({ ok: true });
  },
  { auth: false }
);
