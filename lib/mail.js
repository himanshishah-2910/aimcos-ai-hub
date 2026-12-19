import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import { httpError } from './server';

function creds(s) {
  if (!s.gmail_user || !s.gmail_pass)
    throw httpError('Gmail not connected — add Gmail ID + App Password in Settings → Gmail', 400);
  return { user: s.gmail_user.trim(), pass: s.gmail_pass.replace(/\s+/g, '') };
}

export async function withImap(s, fn) {
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: creds(s),
    logger: false,
    socketTimeout: 45000,
  });
  try {
    await client.connect();
  } catch (e) {
    const msg = String(e?.responseText || e?.message || e);
    if (/auth|credential|invalid/i.test(msg))
      throw httpError('Gmail login failed — check Gmail ID and 16-letter App Password in Settings', 400);
    throw httpError('Could not connect to Gmail: ' + msg, 502);
  }
  try {
    return await fn(client);
  } finally {
    try {
      await client.logout();
    } catch {}
  }
}

async function folderPath(c, folder) {
  if (folder === 'sent') {
    const list = await c.list();
    const f = list.find((x) => x.specialUse === '\\Sent');
    return f ? f.path : '[Gmail]/Sent Mail';
  }
  return 'INBOX';
}

function addr(list) {
  return (list || []).map((a) => ({ name: a.name || '', email: a.address || '' }));
}

function fmt(m, folder) {
  const from = addr(m.envelope?.from)[0] || { name: '', email: '' };
  return {
    uid: m.uid,
    folder,
    from: from.name || from.email,
    fromEmail: from.email,
    to: addr(m.envelope?.to),
    subject: m.envelope?.subject || '(no subject)',
    date: (m.envelope?.date || m.internalDate || new Date()).toISOString?.() || String(m.internalDate),
    seen: m.flags ? m.flags.has('\\Seen') : true,
  };
}

export async function listEmails(s, { folder = 'inbox', limit = 25, query, unreadOnly, from, since } = {}) {
  limit = Math.min(Math.max(Number(limit) || 25, 1), 60);
  return withImap(s, async (c) => {
    const path = await folderPath(c, folder);
    const lock = await c.getMailboxLock(path);
    try {
      const crit = {};
      if (query) crit.gmraw = query;
      if (unreadOnly) crit.seen = false;
      if (from) crit.from = from;
      if (since) crit.since = new Date(since);
      let range;
      let opts = {};
      if (Object.keys(crit).length) {
        const uids = ((await c.search(crit, { uid: true })) || []).sort((a, b) => b - a).slice(0, limit);
        if (!uids.length) return [];
        range = uids;
        opts = { uid: true };
      } else {
        const total = c.mailbox.exists || 0;
        if (!total) return [];
        range = `${Math.max(1, total - limit + 1)}:*`;
      }
      const out = [];
      for await (const m of c.fetch(range, { uid: true, envelope: true, flags: true, internalDate: true }, opts))
        out.push(fmt(m, folder));
      return out.sort((a, b) => b.uid - a.uid).slice(0, limit);
    } finally {
      lock.release();
    }
  });
}

function htmlToText(html = '') {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

export async function readEmail(s, { uid, folder = 'inbox' }) {
  return withImap(s, async (c) => {
    const path = await folderPath(c, folder);
    const lock = await c.getMailboxLock(path);
    try {
      const m = await c.fetchOne(String(uid), { source: true, envelope: true }, { uid: true });
      if (!m) throw httpError('Email not found', 404);
      const p = await simpleParser(m.source);
      const text = (p.text || htmlToText(p.html || '')).trim();
      return {
        uid: Number(uid),
        folder,
        subject: p.subject || '(no subject)',
        from: p.from?.text || '',
        fromEmail: p.from?.value?.[0]?.address || '',
        to: p.to?.text || '',
        date: (p.date || new Date()).toISOString(),
        text: text.slice(0, 9000),
        attachments: (p.attachments || []).map((a) => a.filename).filter(Boolean),
      };
    } finally {
      lock.release();
    }
  });
}

export async function mailboxStats(s, { days = 7 } = {}) {
  days = Math.min(Math.max(Number(days) || 7, 1), 90);
  const since = new Date(Date.now() - days * 86400000);
  return withImap(s, async (c) => {
    const res = { days };
    let lock = await c.getMailboxLock('INBOX');
    try {
      res.inbox_total = c.mailbox.exists || 0;
      res.received_in_period = ((await c.search({ since })) || []).length;
      res.unread = ((await c.search({ seen: false })) || []).length;
      const total = c.mailbox.exists || 0;
      const counts = {};
      if (total) {
        for await (const m of c.fetch(`${Math.max(1, total - 49)}:*`, { envelope: true })) {
          const f = m.envelope?.from?.[0];
          const k = f?.name || f?.address || 'Unknown';
          counts[k] = (counts[k] || 0) + 1;
        }
      }
      res.top_senders = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ name, count }));
    } finally {
      lock.release();
    }
    const sentPath = await folderPath(c, 'sent');
    lock = await c.getMailboxLock(sentPath);
    try {
      res.sent_in_period = ((await c.search({ since })) || []).length;
      const recips = {};
      const total = c.mailbox.exists || 0;
      if (total) {
        for await (const m of c.fetch(`${Math.max(1, total - 29)}:*`, { envelope: true })) {
          for (const t of m.envelope?.to || []) {
            const k = t.address || t.name;
            if (k) recips[k] = (recips[k] || 0) + 1;
          }
        }
      }
      res.recent_recipients = Object.entries(recips)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([email, count]) => ({ email, count }));
    } finally {
      lock.release();
    }
    return res;
  });
}

function esc(t = '') {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function sendEmail(s, { to, subject, body, cc, attachments, html: customHtml }) {
  const c = creds(s);
  if (!to) throw httpError('Recipient email is missing', 400);
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: c,
  });
  const sig = s.signature ? `\n\n${s.signature}` : '';
  const text = `${body || ''}${sig}`;
  const html = customHtml
    ? `${customHtml}${s.signature ? `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1f2937;margin-top:18px">${esc(s.signature).replace(/\n/g, '<br>')}</div>` : ''}`
    : `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1f2937">${esc(text).replace(/\n/g, '<br>')}</div>`;
  try {
    const info = await transporter.sendMail({
      from: s.sender_name ? `"${s.sender_name.replace(/"/g, '')}" <${c.user}>` : c.user,
      to,
      cc: cc || undefined,
      subject: subject || '(no subject)',
      text,
      html,
      attachments: attachments?.length ? attachments : undefined,
    });
    return { ok: true, messageId: info.messageId, to, subject, sentAt: new Date().toISOString() };
  } catch (e) {
    const msg = String(e?.message || e);
    if (/auth|Username and Password/i.test(msg))
      throw httpError('Gmail rejected the login — check App Password in Settings', 400);
    throw httpError('Mail not sent: ' + msg, 502);
  }
}

export async function testGmail(s) {
  return withImap(s, async (c) => {
    const st = await c.status('INBOX', { messages: true, unseen: true });
    return { messages: st.messages, unseen: st.unseen };
  });
}
