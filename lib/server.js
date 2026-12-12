import { cookies } from 'next/headers';

// Supabase (card scanner project). The anon key is public by design; every
// table is locked and reachable only through token-checked RPC functions.
const SB_URL = 'https://pqeytjkhstanghzsnfiz.supabase.co';
const SB_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBxZXl0amtoc3RhbmdoenNuZml6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ5ODg2OTYsImV4cCI6MjExMDU2NDY5Nn0.OUFbqssNFa0HNqXcY_COq2_Q7aHU0FMjGDOVhRgaBlQ';

export const COOKIE = 'ah_token';

export function httpError(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function json(data, status = 200) {
  return Response.json(data, { status });
}

export async function rpc(fn, args = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    cache: 'no-store',
  });
  const txt = await r.text();
  if (!r.ok) {
    if (txt.includes('unauthorized')) throw httpError('Session expired — please login again', 401);
    if (txt.includes('Could not find the function'))
      throw httpError('Database not set up yet — run db/schema.sql in Supabase', 500);
    throw httpError(`Database error: ${txt.slice(0, 200)}`, 500);
  }
  return txt ? JSON.parse(txt) : null;
}

export async function getToken() {
  const c = await cookies();
  return c.get(COOKIE)?.value || null;
}

// Wraps an API route: checks login, gives handler a ctx with lazy settings.
export function api(handler, { auth = true } = {}) {
  return async (req) => {
    try {
      const token = await getToken();
      if (auth && !token) return json({ error: 'Please login' }, 401);
      let cache = null;
      const ctx = {
        token,
        async settings() {
          if (!cache) cache = (await rpc('ah_get_settings', { t: token })) || {};
          return cache;
        },
      };
      return await handler(req, ctx);
    } catch (e) {
      console.error(e);
      return json({ error: e.message || 'Something went wrong' }, e.status || 500);
    }
  };
}

export async function body(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
