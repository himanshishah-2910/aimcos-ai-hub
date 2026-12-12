'use client';
import { useEffect, useRef } from 'react';

const COLORS = ['#7c3aed', '#db2777', '#2563eb', '#059669', '#ea580c', '#0891b2', '#9333ea', '#dc2626', '#ca8a04', '#4f46e5'];
export function colorFor(s = '') {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
}
export function initials(s = '') {
  const p = s.replace(/[^A-Za-z0-9઀-૿ऀ-ॿ ]/g, ' ').trim().split(/\s+/);
  return ((p[0]?.[0] || '?') + (p[1]?.[0] || '')).toUpperCase();
}
export function Avatar({ name, size = 46 }) {
  return (
    <div className="avatar" style={{ background: colorFor(name), width: size, height: size }}>
      {initials(name)}
    </div>
  );
}
export function shortDate(d) {
  const dt = new Date(d);
  const now = new Date();
  if (dt.toDateString() === now.toDateString()) return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
export function fullDate(d) {
  return new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function Conversation({ messages, interim, agentName = 'Agent', youName = 'You', className = '', style }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [messages, interim]);
  return (
    <div className={`convo ${className}`} ref={ref} style={style}>
      {messages.map((m, i) => (
        <div key={i} className={`bubble ${m.role}`}>
          <div className="bubble-who">{m.role === 'user' ? youName : agentName}</div>
          {m.content}
        </div>
      ))}
      {interim && (
        <div className="bubble user interim">
          <div className="bubble-who">{youName}</div>
          {interim}
        </div>
      )}
    </div>
  );
}

export function Composer({ onSend, disabled, placeholder = 'Type a message…' }) {
  const ref = useRef(null);
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        const v = ref.current.value.trim();
        if (!v) return;
        ref.current.value = '';
        onSend(v);
      }}
    >
      <input ref={ref} className="input" placeholder={placeholder} disabled={disabled} />
      <button className="btn btn-primary" disabled={disabled}>
        Send ➤
      </button>
    </form>
  );
}

const LANG_NAME = { en: 'English', hi: 'हिंदी', gu: 'ગુજરાતી' };
export function LangChip({ lang, dark = true }) {
  return (
    <span
      className="chip"
      style={dark ? { background: 'rgba(255,255,255,.14)', color: '#fff', fontSize: '1rem', padding: '8px 14px' } : { fontSize: '1rem' }}
      title="Language is detected automatically from your voice"
    >
      🌐 Auto language · {LANG_NAME[lang] || 'English'}
    </span>
  );
}
