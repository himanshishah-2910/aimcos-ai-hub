import { api, json, body, rpc } from '@/lib/server';
import { chat, langRule, cleanHistory } from '@/lib/ai';
import { listEmails, readEmail, mailboxStats, sendEmail } from '@/lib/mail';

export const maxDuration = 120;

const tools = [
  {
    type: 'function',
    function: {
      name: 'list_emails',
      description:
        'List emails from the inbox or sent folder (newest first). Use query for Gmail search syntax like "from:amit newer_than:2d", "subject:invoice", "is:unread".',
      parameters: {
        type: 'object',
        properties: {
          folder: { type: 'string', enum: ['inbox', 'sent'] },
          limit: { type: 'integer', description: 'How many, default 10, max 40' },
          query: { type: 'string', description: 'Gmail search query (optional)' },
          unread_only: { type: 'boolean' },
        },
        required: ['folder'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_email',
      description: 'Read the full text of one email by uid (get uid from list_emails or the selected email).',
      parameters: {
        type: 'object',
        properties: { uid: { type: 'integer' }, folder: { type: 'string', enum: ['inbox', 'sent'] } },
        required: ['uid', 'folder'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mailbox_stats',
      description:
        'Counts: received in last N days, unread, total, sent in last N days, top senders and recent recipients.',
      parameters: { type: 'object', properties: { days: { type: 'integer' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'draft_email',
      description: 'Show a composed email draft on screen for review (does NOT send).',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string' },
          cc: { type: 'string' },
          subject: { type: 'string' },
          body: { type: 'string', description: 'Full email body with greeting and sign-off, plain text' },
        },
        required: ['subject', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_email',
      description: 'Actually send an email from the connected Gmail. Only when the user clearly asked to send.',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'Recipient email address(es), comma separated' },
          cc: { type: 'string' },
          subject: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['to', 'subject', 'body'],
      },
    },
  },
];

export const POST = api(async (req, ctx) => {
  const { message, history = [], lang = 'en', selected, draft } = await body(req);
  const s = await ctx.settings();
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' });

  const system = `You are "AIMCOS Mail Agent" — a smart, friendly, expressive voice assistant that manages the Gmail account ${s.gmail_user || '(not connected)'}${s.sender_name ? ` of ${s.sender_name}` : ''}. Today is ${now} (India time).
Rules:
- Always use tools to get real data. Never invent emails, names, counts or addresses.
- To write an email: compose a professional email and call draft_email so it appears on screen. Sign off as ${s.sender_name || 'the user'}${s.company_name ? `, ${s.company_name}` : ''}.
- Call send_email only when the user clearly asks to send (e.g. "send it", "mokli do", "મોકલી દો", "भेज दो"). If the recipient address is unknown, ask for it. After sending, confirm in one short line.
- If the user says "this mail" / "aa mail", they mean the SELECTED email below.
- For summaries give only the 2-3 key points in short spoken sentences.
- Email subject/body language: English unless the user asks for Hindi or Gujarati. Your spoken reply follows the language rule.
- Keep spoken replies very short (1-2 sentences, under 25 words) — the details appear on screen.
${langRule(lang)}
SELECTED EMAIL: ${selected ? JSON.stringify(selected) : 'none'}
CURRENT DRAFT ON SCREEN: ${draft ? JSON.stringify(draft) : 'none'}`;

  const messages = [{ role: 'system', content: system }, ...cleanHistory(history, 12), { role: 'user', content: message }];
  const actions = [];
  let reply = '';

  for (let i = 0; i < 6; i++) {
    const m = await chat(s, messages, { tools, temperature: 0.5, max_tokens: 1200 });
    if (!m.tool_calls?.length) {
      reply = m.content || '';
      break;
    }
    messages.push(m);
    for (const call of m.tool_calls) {
      let args = {};
      try {
        args = JSON.parse(call.function.arguments || '{}');
      } catch {}
      let result;
      try {
        switch (call.function.name) {
          case 'list_emails': {
            const items = await listEmails(s, {
              folder: args.folder,
              limit: Math.min(args.limit || 10, 40),
              query: args.query,
              unreadOnly: args.unread_only,
            });
            actions.push({
              type: 'list',
              title: `${args.folder === 'sent' ? 'Sent' : 'Inbox'}${args.query ? ` · "${args.query}"` : ''}${args.unread_only ? ' · unread' : ''}`,
              items,
            });
            result = items.map(({ uid, folder, from, fromEmail, to, subject, date, seen }) => ({
              uid, folder, from, fromEmail, to: to?.map((t) => t.email).join(', '), subject, date, seen,
            }));
            break;
          }
          case 'read_email': {
            const e = await readEmail(s, { uid: args.uid, folder: args.folder || 'inbox' });
            actions.push({ type: 'email', data: e });
            result = e;
            break;
          }
          case 'mailbox_stats': {
            const st = await mailboxStats(s, { days: args.days || 7 });
            actions.push({ type: 'stats', data: st });
            result = st;
            break;
          }
          case 'draft_email': {
            actions.push({ type: 'draft', data: args });
            result = { shown_on_screen: true };
            break;
          }
          case 'send_email': {
            const r = await sendEmail(s, args);
            actions.push({ type: 'sent', data: { ...args, sentAt: r.sentAt } });
            await rpc('ah_rec_save', {
              t: ctx.token,
              k: 'mail_log',
              rid: null,
              d: { to: args.to, subject: args.subject, source: 'mail-agent', sentAt: r.sentAt },
            }).catch(() => {});
            result = { sent: true, to: args.to };
            break;
          }
          default:
            result = { error: 'unknown tool' };
        }
      } catch (e) {
        result = { error: e.message };
        actions.push({ type: 'error', text: e.message });
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 14000) });
    }
  }
  if (!reply) reply = lang === 'gu' ? 'થઈ ગયું.' : lang === 'hi' ? 'हो गया।' : 'Done.';
  return json({ reply, actions });
});
