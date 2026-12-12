'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Shell, { apiFetch, useHub, LangPicker } from '@/components/Shell';
import Orb, { STATUS_TEXT } from '@/components/Orb';
import { useVoiceLoop } from '@/components/useVoiceLoop';
import { Avatar, Conversation, Composer, shortDate, fullDate } from '@/components/ui';
import { speechSupported } from '@/lib/voice';

const GREETING = {
  en: 'Hello! I am your AIMCOS mail agent. Ask me to read, summarise, write or send any email.',
  hi: 'नमस्ते! मैं आपकी AIMCOS मेल एजेंट हूँ। कोई भी ईमेल पढ़ने, समराइज़ करने, लिखने या भेजने के लिए कहिए।',
  gu: 'નમસ્તે! હું તમારી AIMCOS મેલ એજન્ટ છું. કોઈ પણ મેલ વાંચવા, સમરી આપવા, લખવા કે મોકલવા માટે કહો.',
};

const SUGGESTIONS = {
  en: ['How many mails came today?', 'Summarise my latest 5 emails', 'Show unread emails', 'Write a thank-you mail'],
  hi: ['आज कितने मेल आए?', 'मेरे लेटेस्ट 5 मेल का समरी दो', 'अनरीड मेल दिखाओ', 'एक थैंक यू मेल लिखो'],
  gu: ['આજે કેટલા મેલ આવ્યા?', 'મારા છેલ્લા 5 મેલની સમરી આપો', 'વાંચ્યા વગરના મેલ બતાવો', 'એક થેન્ક યુ મેલ લખો'],
};

function EmailCard({ e }) {
  return (
    <div className="rcard">
      <div className="rcard-head">
        <span className="rcard-tag" style={{ background: '#2563eb' }}>EMAIL</span>
        <span style={{ flex: 1 }}>{e.subject}</span>
      </div>
      <div className="kv" style={{ marginBottom: 12 }}>
        <b>From</b><span>{e.from}</span>
        <b>To</b><span>{e.to}</span>
        <b>Date</b><span>{fullDate(e.date)}</span>
        {e.attachments?.length > 0 && (<><b>Files</b><span>📎 {e.attachments.join(', ')}</span></>)}
      </div>
      <div className="mail-body" style={{ maxHeight: 360, overflowY: 'auto' }}>{e.text || '(empty)'}</div>
    </div>
  );
}

function DraftCard({ d, onChange, onSend, sending }) {
  return (
    <div className="rcard draft">
      <div className="rcard-head">
        <span className="rcard-tag" style={{ background: '#7c3aed' }}>DRAFT</span>
        <span style={{ flex: 1 }}>Ready to send — edit if needed</span>
      </div>
      <div className="field" style={{ marginBottom: 10 }}>
        <label>To</label>
        <input className="input" value={d.to || ''} onChange={(e) => onChange({ ...d, to: e.target.value })} placeholder="name@company.com" />
      </div>
      <div className="field" style={{ marginBottom: 10 }}>
        <label>Subject</label>
        <input className="input" value={d.subject || ''} onChange={(e) => onChange({ ...d, subject: e.target.value })} />
      </div>
      <div className="field" style={{ marginBottom: 12 }}>
        <label>Message</label>
        <textarea className="textarea" style={{ minHeight: 220 }} value={d.body || ''} onChange={(e) => onChange({ ...d, body: e.target.value })} />
      </div>
      <button className="btn btn-green btn-block btn-lg" onClick={onSend} disabled={sending || !d.to}>
        {sending ? <span className="spinner" /> : '✈'} Send email
      </button>
    </div>
  );
}

function ActionCard({ a, onOpen }) {
  if (a.type === 'list')
    return (
      <div className="rcard">
        <div className="rcard-head">
          <span className="rcard-tag" style={{ background: '#0891b2' }}>{a.items.length} MAILS</span>
          <span>{a.title}</span>
        </div>
        {a.items.length === 0 && <div className="empty">No emails found</div>}
        {a.items.slice(0, 12).map((m) => (
          <div key={m.folder + m.uid} className="mail-item" onClick={() => onOpen(m)} style={{ padding: '9px 8px' }}>
            <Avatar name={m.from} size={38} />
            <div className="mail-meta">
              <div className="mail-from"><span>{m.from}</span><span className="mail-date">{shortDate(m.date)}</span></div>
              <div className="mail-subj">{m.subject}</div>
            </div>
          </div>
        ))}
      </div>
    );
  if (a.type === 'email') return <EmailCard e={a.data} />;
  if (a.type === 'stats') {
    const s = a.data;
    return (
      <div className="rcard">
        <div className="rcard-head"><span className="rcard-tag" style={{ background: '#ea580c' }}>STATS</span><span>Last {s.days} days</span></div>
        <div className="stat-grid" style={{ marginBottom: 12 }}>
          <div className="stat"><div className="n">{s.received_in_period}</div><div className="l">Received</div></div>
          <div className="stat"><div className="n">{s.sent_in_period}</div><div className="l">Sent</div></div>
          <div className="stat"><div className="n">{s.unread}</div><div className="l">Unread</div></div>
          <div className="stat"><div className="n">{s.inbox_total}</div><div className="l">Total inbox</div></div>
        </div>
        {s.top_senders?.length > 0 && (<><div className="section-label">Top senders</div>{s.top_senders.map((t) => <div key={t.name} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span>{t.name}</span><b>{t.count}</b></div>)}</>)}
        {s.recent_recipients?.length > 0 && (<><div className="section-label" style={{ marginTop: 12 }}>Recently mailed</div>{s.recent_recipients.map((t) => <div key={t.email} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span>{t.email}</span><b>{t.count}</b></div>)}</>)}
      </div>
    );
  }
  if (a.type === 'sent')
    return (
      <div className="rcard sent">
        <div className="rcard-head"><span className="rcard-tag" style={{ background: '#059669' }}>SENT ✓</span><span>{a.data.subject}</span></div>
        <div className="kv"><b>To</b><span>{a.data.to}</span><b>Time</b><span>{fullDate(a.data.sentAt)}</span></div>
      </div>
    );
  if (a.type === 'error') return <div className="rcard err"><b>⚠ </b>{a.text}</div>;
  return null;
}

function MailAgent() {
  const { lang, setLang, toast } = useHub();
  const [folder, setFolder] = useState('inbox');
  const [mails, setMails] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [account, setAccount] = useState('');
  const [selected, setSelected] = useState(null);
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState(null);
  const [sending, setSending] = useState(false);
  const draftRef = useRef(null);
  const selRef = useRef(null);
  draftRef.current = draft;
  selRef.current = selected;

  const loadList = useCallback(
    async (f = folder) => {
      setLoadingList(true);
      try {
        const d = await apiFetch(`/api/mail/list?folder=${f}&limit=40`);
        setMails(d.items);
        setAccount(d.account);
      } catch (e) {
        toast(e.message, 'error');
        setMails([]);
      }
      setLoadingList(false);
    },
    [folder, toast]
  );
  useEffect(() => {
    loadList(folder);
  }, [folder]); // eslint-disable-line react-hooks/exhaustive-deps

  const handler = useCallback(
    async (text, history) => {
      if (text === null) return { reply: GREETING[lang] };
      const prior = history.slice(0, -1);
      const sel = selRef.current;
      const d = await apiFetch('/api/mail/agent', {
        body: {
          message: text,
          history: prior,
          lang,
          selected: sel ? { uid: sel.uid, folder: sel.folder, subject: sel.subject, from: sel.from, fromEmail: sel.fromEmail } : null,
          draft: draftRef.current,
        },
      });
      const acts = d.actions || [];
      const newDraft = [...acts].reverse().find((a) => a.type === 'draft');
      if (newDraft) setDraft(newDraft.data);
      if (acts.some((a) => a.type === 'sent')) {
        setDraft(null);
        if (folder === 'sent') loadList('sent');
      }
      setTurns((t) => [{ id: Date.now(), q: text, reply: d.reply, actions: acts.filter((a) => a.type !== 'draft') }, ...t]);
      return { reply: d.reply };
    },
    [lang, folder, loadList]
  );

  const v = useVoiceLoop({ handler, lang, onError: (m) => toast(m, 'error') });

  const openMail = async (m) => {
    setSelected(m);
    try {
      const d = await apiFetch(`/api/mail/read?uid=${m.uid}&folder=${m.folder}`);
      setTurns((t) => [{ id: Date.now(), q: null, reply: null, actions: [{ type: 'email', data: d.email }] }, ...t]);
      setMails((list) => list.map((x) => (x.uid === m.uid && x.folder === m.folder ? { ...x, seen: true } : x)));
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const sendDraft = async () => {
    setSending(true);
    try {
      const r = await apiFetch('/api/mail/send', { body: { ...draft, source: 'mail-agent' } });
      setTurns((t) => [{ id: Date.now(), q: null, reply: null, actions: [{ type: 'sent', data: { ...draft, sentAt: r.sentAt } }] }, ...t]);
      setDraft(null);
      toast('Email sent ✓', 'ok');
      if (folder === 'sent') loadList('sent');
    } catch (e) {
      toast(e.message, 'error');
    }
    setSending(false);
  };

  const ask = (q) => v.sendText(q);

  return (
    <div className="mail-grid">
      {/* LEFT: inbox */}
      <div className="card mail-col" style={{ padding: 18 }}>
        <div className="card-title" style={{ marginBottom: 12 }}>
          <div>
            <h3>📥 Mailbox</h3>
            <div className="hint" style={{ marginTop: 2 }}>{account || 'Gmail not connected'}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => loadList(folder)} disabled={loadingList}>
            {loadingList ? <span className="spinner dark" /> : '↻'}
          </button>
        </div>
        <div className="tabs" style={{ marginBottom: 12 }}>
          <button className={folder === 'inbox' ? 'on' : ''} onClick={() => setFolder('inbox')}>Inbox</button>
          <button className={folder === 'sent' ? 'on' : ''} onClick={() => setFolder('sent')}>Sent</button>
        </div>
        <div className="mail-list">
          {loadingList && !mails.length && <div className="empty"><span className="spinner dark" /> Loading mails…</div>}
          {!loadingList && !mails.length && (
            <div className="empty">
              No mails to show.
              <br />
              <a href="/settings" style={{ color: 'var(--c1)', fontWeight: 800 }}>Connect Gmail in Settings →</a>
            </div>
          )}
          {mails.map((m) => {
            const who = folder === 'sent' ? m.to?.[0]?.name || m.to?.[0]?.email || '—' : m.from;
            return (
              <div
                key={m.folder + m.uid}
                className={`mail-item ${!m.seen ? 'unread' : ''} ${selected?.uid === m.uid && selected?.folder === m.folder ? 'sel' : ''}`}
                onClick={() => openMail(m)}
              >
                <Avatar name={who} />
                <div className="mail-meta">
                  <div className="mail-from">
                    <span>{folder === 'sent' ? `To: ${who}` : who}</span>
                    <span className="mail-date">{shortDate(m.date)}</span>
                  </div>
                  <div className="mail-subj">{!m.seen && <span className="dot" style={{ marginRight: 6 }} />}{m.subject}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* CENTER: agent + conversation */}
      <div className="center-col">
        <div className="stage">
          <LangPicker lang={lang} setLang={setLang} />
          <Orb status={v.status} size={210} onClick={v.status === 'speaking' ? v.interrupt : undefined} />
          <div className="stage-status">{STATUS_TEXT[v.status]?.[lang] || v.status}</div>
          <div className="stage-sub">
            {v.interim ||
              (selected ? `Selected: "${selected.subject.slice(0, 60)}"` : v.active ? '' : 'Press the mic and start talking')}
          </div>
          <div className="stage-controls">
            {!v.active ? (
              <button
                className="mic-btn"
                title="Start talking"
                onClick={() => (v.messages.length ? v.resume() : v.start({ agentFirst: true }))}
                disabled={!speechSupported()}
              >
                🎙️
              </button>
            ) : (
              <button className="mic-btn live" title="Stop" onClick={v.stop}>■</button>
            )}
          </div>
          {!speechSupported() && <div className="stage-sub">Voice input needs Chrome or Edge — you can still type below.</div>}
        </div>
        <div className="card mail-col" style={{ padding: 18 }}>
          <div className="card-title" style={{ marginBottom: 8 }}>
            <h3>💬 Conversation</h3>
            {v.messages.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => { v.reset(); setTurns([]); setDraft(null); }}>Clear</button>}
          </div>
          {v.messages.length === 0 ? (
            <div style={{ flex: 1 }}>
              <div className="section-label">Try saying</div>
              <div className="row">
                {SUGGESTIONS[lang].map((s) => (
                  <button key={s} className="btn btn-soft" onClick={() => ask(s)}>{s}</button>
                ))}
              </div>
            </div>
          ) : (
            <Conversation messages={v.messages} interim={v.interim} agentName="Mail Agent" style={{ flex: 1 }} />
          )}
          <Composer onSend={ask} disabled={v.status === 'thinking'} placeholder="Type or speak: “Write a mail to …”" />
        </div>
      </div>

      {/* RIGHT: live results */}
      <div className="card mail-col" style={{ padding: 18 }}>
        <div className="card-title" style={{ marginBottom: 12 }}>
          <h3>⚡ Live Results</h3>
          {selected && (
            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-soft btn-sm" onClick={() => ask(lang === 'gu' ? 'આ મેલની સમરી આપો' : lang === 'hi' ? 'इस मेल का समरी दो' : 'Summarise the selected email')}>Summarise</button>
              <button className="btn btn-soft btn-sm" onClick={() => ask(lang === 'gu' ? 'આ મેલનો પ્રોફેશનલ જવાબ લખો' : lang === 'hi' ? 'इस मेल का प्रोफेशनल रिप्लाई लिखो' : 'Write a professional reply to the selected email')}>Reply</button>
            </div>
          )}
        </div>
        <div className="results">
          {draft && <DraftCard d={draft} onChange={setDraft} onSend={sendDraft} sending={sending} />}
          {v.status === 'thinking' && (
            <div className="rcard" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <span className="spinner dark" /> Working on it…
            </div>
          )}
          {!draft && turns.length === 0 && v.status !== 'thinking' && (
            <div className="empty">
              Results appear here live —
              <br />
              emails, summaries, drafts and counts.
            </div>
          )}
          {turns.map((t) => (
            <div key={t.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {t.q && <div className="chip" style={{ alignSelf: 'flex-start' }}>🗣 {t.q}</div>}
              {t.actions.map((a, i) => (
                <ActionCard key={i} a={a} onOpen={openMail} />
              ))}
              {t.reply && (
                <div className="rcard" style={{ background: 'var(--soft)', borderColor: 'transparent' }}>
                  <div className="rcard-head" style={{ marginBottom: 6 }}><span className="rcard-tag" style={{ background: 'var(--c1)' }}>AGENT</span></div>
                  <pre>{t.reply}</pre>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="Talking Mail Agent" icon="🎙️" color="mail" showLang={false}>
      <MailAgent />
    </Shell>
  );
}
