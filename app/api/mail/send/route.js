import { api, json, body, rpc } from '@/lib/server';
import { sendEmail } from '@/lib/mail';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { to, subject, body: text, cc, source = 'manual', lead } = await body(req);
  const s = await ctx.settings();
  const r = await sendEmail(s, { to, subject, body: text, cc });
  await rpc('ah_rec_save', {
    t: ctx.token,
    k: 'mail_log',
    rid: null,
    d: { to, subject, source, lead: lead || null, sentAt: r.sentAt },
  }).catch(() => {});
  return json(r);
});
