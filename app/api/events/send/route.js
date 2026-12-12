import { api, json, body, rpc } from '@/lib/server';
import { sendEmail } from '@/lib/mail';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { attendeeId, to, subject, body: text, stage = 'mail', fileIds = [] } = await body(req);
  if (!to) return json({ error: 'No email address' }, 400);
  const s = await ctx.settings();
  const attachments = [];
  for (const id of fileIds.slice(0, 3)) {
    const f = await rpc('ah_file_get', { t: ctx.token, rid: id });
    if (f?.b64) attachments.push({ filename: f.name || 'attachment', content: Buffer.from(f.b64, 'base64'), contentType: f.mime });
  }
  const r = await sendEmail(s, { to, subject, body: text, attachments });
  if (attendeeId) await rpc('ah_att_mailed', { t: ctx.token, aid: attendeeId, stage });
  await rpc('ah_rec_save', { t: ctx.token, k: 'mail_log', rid: null, d: { to, subject, source: 'events', stage, sentAt: r.sentAt } }).catch(() => {});
  return json(r);
});
