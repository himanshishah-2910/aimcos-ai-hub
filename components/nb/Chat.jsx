'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import Orb, { STATUS_TEXT } from '@/components/Orb';
import { useVoiceLoop } from '@/components/useVoiceLoop';
import { LangChip } from '@/components/ui';

// light markdown: **bold**, bullet lines, numbered lines, [n] citations
function Inline({ text, meta, onCite }) {
  const parts = String(text).split(/(\[\d+\]|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    const m = p.match(/^\[(\d+)\]$/);
    if (m) {
      const c = meta?.citations?.find((x) => x.n === Number(m[1]));
      return c ? <button key={i} className="cite" onClick={() => onCite(c)} title={c.source}>{m[1]}</button> : null;
    }
    if (/^\*\*[^*]+\*\*$/.test(p)) return <b key={i}>{p.slice(2, -2)}</b>;
    return <span key={i}>{p.replace(/^#+\s*/, '')}</span>;
  });
}

function Answer({ text, meta, onCite }) {
  const lines = String(text).split('\n');
  return (
    <>
      <div className="nb-answer">
        {lines.map((l, i) => {
          const b = l.match(/^\s*[-*•]\s+(.*)/);
          const n = l.match(/^\s*(\d+)[.)]\s+(.*)/);
          if (b) return <div key={i} className="li"><span className="dot" /><div><Inline text={b[1]} meta={meta} onCite={onCite} /></div></div>;
          if (n) return <div key={i} className="li"><span className="num">{n[1]}</span><div><Inline text={n[2]} meta={meta} onCite={onCite} /></div></div>;
          if (!l.trim()) return <div key={i} style={{ height: 8 }} />;
          return <div key={i}><Inline text={l} meta={meta} onCite={onCite} /></div>;
        })}
      </div>
      {meta?.calcs?.length > 0 && <div className="calc-note">🧮 Calculated exactly from your spreadsheet</div>}
    </>
  );
}

export default function Chat({ nb, ids, overview, notebookName }) {
  const { toast } = useHub();
  const [voiceOn, setVoiceOn] = useState(false);
  const [present, setPresent] = useState(false);
  const [cite, setCite] = useState(null);
  const voiceRef = useRef(false);
  voiceRef.current = voiceOn || present;
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const handler = useCallback(
    async (text, history) => {
      if (text === null) {
        const hello = `Hello! I can answer anything from "${notebookName}". What would you like to know?`;
        return { reply: hello, speak: hello };
      }
      const d = await apiFetch('/api/notebooks/chat', { body: { nb, ids: idsRef.current, messages: history } });
      const clean = d.reply.replace(/\s*\[\d+\]/g, '').replace(/[*#_`]/g, '');
      return { reply: d.reply, speak: clean, silent: !voiceRef.current, meta: { citations: d.citations, calcs: d.calcs } };
    },
    [nb, notebookName]
  );
  const v = useVoiceLoop({ handler, onError: (m) => toast(m, 'error') });

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [v.messages, v.status]);

  const send = (q) => {
    if (!q?.trim()) return;
    v.sendText(q);
  };

  const startVoice = () => {
    setVoiceOn(true);
    if (v.messages.length) v.resume();
    else v.start({ agentFirst: true });
  };
  const stopVoice = () => {
    setVoiceOn(false);
    v.stop();
  };

  const thread = (
    <div className="nb-chat-list" ref={listRef}>
      {v.messages.length === 0 && overview && (
        <div className="nb-welcome">
          <h2>{overview.title || notebookName}</h2>
          <p>{overview.summary}</p>
          {overview.topics?.length > 0 && <div className="row" style={{ gap: 8, margin: '12px 0' }}>{overview.topics.map((t) => <span key={t} className="chip">{t}</span>)}</div>}
        </div>
      )}
      {v.messages.map((m, i) => (
        <div key={i} className={`nb-msg ${m.role}`}>
          {m.role === 'assistant' ? <Answer text={m.content} meta={m.meta} onCite={setCite} /> : m.content}
        </div>
      ))}
      {(v.status === 'thinking' || v.status === 'hearing') && <div className="nb-msg assistant typing"><span /><span /><span /></div>}
    </div>
  );

  const questions = overview?.questions || [];

  return (
    <div className="nb-chat">
      <div className="nb-chat-top">
        <div className="row">
          {!voiceOn ? (
            <button className="btn btn-soft" onClick={startVoice}>🎙️ Talk to your sources</button>
          ) : (
            <button className="btn btn-red" onClick={stopVoice}>■ Stop voice</button>
          )}
          <button className="btn btn-ghost" onClick={() => { setPresent(true); setVoiceOn(true); if (!v.active) (v.messages.length ? v.resume() : v.start({ agentFirst: true })); }}>🖥 Presenter mode</button>
          {voiceOn && <span className="chip chip-ok">{STATUS_TEXT[v.status]?.[v.lang] || v.status}</span>}
        </div>
        {v.messages.length > 0 && <button className="btn btn-ghost btn-sm" onClick={v.reset}>Clear chat</button>}
      </div>

      {thread}

      {questions.length > 0 && v.messages.length < 2 && (
        <div className="row" style={{ gap: 8, margin: '10px 0' }}>
          {questions.map((q) => <button key={q} className="btn btn-soft btn-sm" style={{ whiteSpace: 'normal', textAlign: 'left' }} onClick={() => send(q)}>{q}</button>)}
        </div>
      )}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(inputRef.current.value); inputRef.current.value = ''; }}>
        <input ref={inputRef} className="input" style={{ fontSize: '1.1rem' }} placeholder="Ask anything about your sources…" disabled={v.status === 'thinking'} />
        <button className="btn btn-primary" disabled={v.status === 'thinking'}>Ask ➤</button>
      </form>

      {cite && (
        <div className="modal-bg" onClick={() => setCite(null)}>
          <div className="modal" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
            <div className="card-title"><h3>📄 Source [{cite.n}] — {cite.source}</h3><button className="btn btn-ghost" onClick={() => setCite(null)}>✕</button></div>
            <pre className="mail-body" style={{ background: '#f9fafb', padding: 18, borderRadius: 14, maxHeight: 420, overflowY: 'auto' }}>{cite.excerpt}</pre>
          </div>
        </div>
      )}

      {present && (
        <div className="presenter">
          <div className="presenter-top">
            <b>{notebookName}</b>
            <div className="row">
              <LangChip lang={v.lang} />
              <button className="btn btn-ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.3)' }} onClick={() => { setPresent(false); stopVoice(); }}>✕ Exit</button>
            </div>
          </div>
          <div className="presenter-main">
            <Orb status={v.status} size={260} onClick={v.status === 'speaking' ? v.interrupt : undefined} />
            <div className="stage-status" style={{ fontSize: '1.6rem' }}>{STATUS_TEXT[v.status]?.[v.lang] || ''}</div>
            <div className="presenter-text">
              {(() => {
                const last = [...v.messages].reverse().find((m) => m.role === 'assistant');
                const lastQ = [...v.messages].reverse().find((m) => m.role === 'user');
                return (
                  <>
                    {lastQ && <div className="q">“{lastQ.content}”</div>}
                    {last && <div className="a">{last.content.replace(/\s*\[\d+\]/g, '')}</div>}
                  </>
                );
              })()}
            </div>
            {!v.active && v.status !== 'thinking' && v.status !== 'speaking' && (
              <button className="mic-btn" onClick={v.resume} title="Talk">🎙️</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
