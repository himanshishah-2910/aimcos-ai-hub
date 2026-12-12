import { api, rpc, json, body } from '@/lib/server';

export const POST = api(async (req, ctx) => {
  const { oldPassword, newUsername, newPassword } = await body(req);
  if (newPassword && String(newPassword).length < 4)
    return json({ error: 'New password must be at least 4 characters' }, 400);
  const ok = await rpc('ah_change_login', {
    t: ctx.token,
    old_p: String(oldPassword || ''),
    new_u: String(newUsername || ''),
    new_p: String(newPassword || ''),
  });
  if (!ok) return json({ error: 'Current password is wrong' }, 400);
  return json({ ok: true });
});
