import { api, json, body, httpError } from '@/lib/server';
import { sendEmail } from '@/lib/mail';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { to, cc, subject, html, text, attachment } = await body(req);
  const list = String(to || '').split(/[,;\s]+/).filter(Boolean);
  if (!list.length || !list.every((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) throw httpError('Please enter a valid e-mail address', 400);
  const s = await ctx.settings();
  const attachments = [];
  if (attachment?.content) {
    attachments.push({ filename: String(attachment.name || 'Minutes of Meeting.docx').slice(0, 120), content: Buffer.from(attachment.content, 'base64') });
  }
  const r = await sendEmail(s, { to: list.join(', '), cc, subject, body: text || '', html, attachments });
  return json(r);
});
