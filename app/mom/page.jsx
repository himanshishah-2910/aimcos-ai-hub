'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { durationText } from '@/components/mom/momExport';
import {
  current,
  elapsedMs,
  kick,
  pauseRecording,
  queueInfo,
  recordingSupported,
  resumeRecording,
  startRecording,
  stopRecording,
  subscribe,
} from '@/lib/momrec';

const STATUS = {
  recording: ['● Recording', 'chip-bad'],
  processing: ['Writing MoM…', 'chip-warn'],
  ready: ['MoM ready', 'chip-ok'],
  error: ['Needs attention', 'chip-bad'],
  interrupted: ['Stopped unexpectedly', 'chip-warn'],
};

function clock(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function useQueue(meeting) {
  const [q, setQ] = useState(() => queueInfo(meeting));
  useEffect(() => {
    const upd = () => setQ(queueInfo(meeting));
    const un = subscribe(upd);
    window.addEventListener('online', upd);
    window.addEventListener('offline', upd);
    upd();
    return () => {
      un();
      window.removeEventListener('online', upd);
      window.removeEventListener('offline', upd);
    };
  }, [meeting]);
  return q;
}

function Wave({ rec }) {
  const ref = useRef(null);
  useEffect(() => {
    let raf;
    const bars = ref.current?.children || [];
    const loop = () => {
      const lvl = rec?.state === 'recording' && rec.levelFn ? rec.levelFn() : 0;
      for (let i = 0; i < bars.length; i++) {
        const k = 0.35 + 0.65 * Math.abs(Math.sin(Date.now() / 180 + i * 1.7));
        bars[i].style.height = `${8 + lvl * 52 * k}px`;
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [rec]);
  return (
    <div className="mom-wave" ref={ref}>
      {Array.from({ length: 18 }).map((_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}

function Recorder({ onStopped, onStarted }) {
  const { toast } = useHub();
  const [form, setForm] = useState({ client: '', title: '', context: '' });
  const [rec, setRec] = useState(() => current());
  const [, force] = useState(0);
  const [busy, setBusy] = useState(false);
  const recordRef = useRef(current()?.record || null);
  const q = useQueue(rec?.meeting);

  useEffect(() => subscribe(() => setRec(current())), []);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => force((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [rec]);

  const heartbeat = useCallback(async (st) => {
    const r = st.record;
    if (!r || st.sIdx % 2 !== 0) return;
    r.data = { ...r.data, duration_ms: elapsedMs(st), parts: st.sIdx, heartbeat: new Date().toISOString() };
    apiFetch('/api/records', { body: { kind: 'meeting', id: r.id, data: r.data } }).catch(() => {});
  }, []);

  const start = async () => {
    if (!recordingSupported()) return toast('Recording needs Chrome on Android or a computer', 'error');
    setBusy(true);
    try {
      const data = {
        title: form.title.trim() || (form.client.trim() ? `Meeting with ${form.client.trim()}` : 'Meeting'),
        client: form.client.trim(),
        context: form.context.trim(),
        date: new Date().toISOString(),
        status: 'recording',
        duration_ms: 0,
      };
      const d = await apiFetch('/api/records', { body: { kind: 'meeting', data } });
      recordRef.current = d.item;
      await startRecording({ meeting: d.item.id, record: d.item, context: [data.client, data.context].filter(Boolean).join(' — '), onTick: heartbeat });
      setRec(current());
      onStarted?.();
    } catch (e) {
      if (recordRef.current) apiFetch(`/api/records?id=${recordRef.current.id}`, { method: 'DELETE' }).catch(() => {});
      recordRef.current = null;
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const stop = async () => {
    setBusy(true);
    const res = await stopRecording();
    const r = res?.record;
    if (res && r) {
      r.data = { ...r.data, status: 'processing', duration_ms: res.durationMs, parts: res.pieces, ended_at: new Date().toISOString() };
      await apiFetch('/api/records', { body: { kind: 'meeting', id: r.id, data: r.data } }).catch(() => {});
      onStopped?.(r.id);
    }
    setBusy(false);
    setForm({ client: '', title: '', context: '' });
  };

  if (rec) {
    const ms = elapsedMs(rec);
    const done = Math.max(0, rec.sIdx - 1 - q.pending);
    const mins = (n) => (n * 30 >= 60 ? `${Math.floor((n * 30) / 60)} min${(n * 30) % 60 ? ' 30 s' : ''}` : `${n * 30} s`);
    return (
      <div className="card mom-rec-card">
        <div className="mom-rec-title">{rec.record?.data?.title || 'Meeting'}</div>
        <div className={`mom-rec-btn ${rec.state === 'paused' ? 'paused' : ''}`}>{rec.state === 'paused' ? '⏸' : '● REC'}</div>
        <div className="mom-time">{clock(ms)}</div>
        <Wave rec={rec} />
        <div className="mom-health">
          <div><span>📝 Transcribed</span><b className={q.pending > 1 ? 'warn' : ''}>{mins(done)} {q.pending > 1 ? '…' : '✓'}</b></div>
          <div><span>📱 Waiting on this phone</span><b className={q.pending > 1 ? 'warn' : ''}>{q.pending ? mins(q.pending) : 'Nothing ✓'}</b></div>
          <div><span>🔒 Audio saved</span><b>No — deleted after transcribe</b></div>
          <div><span>🌐 Internet</span><b className={q.online ? '' : 'bad'}>{q.online ? 'Online' : 'Offline — still recording'}</b></div>
        </div>
        {q.error && <div className="mom-note">{q.error}{/enabled|Limits/.test(q.error) ? ' — nothing is lost: the minutes wait on this phone.' : ''}</div>}
        {q.lastText && <div className="mom-heard">Last heard: “…{q.lastText.slice(-140)}”</div>}
        <div className="mom-rec-actions">
          {rec.state === 'paused' ? (
            <button className="btn btn-soft btn-lg" onClick={resumeRecording}>▶ Resume</button>
          ) : (
            <button className="btn btn-lg mom-pause" onClick={pauseRecording}>⏸ Pause</button>
          )}
          <button className="btn btn-lg mom-stop" onClick={stop} disabled={busy}>{busy ? <span className="spinner" /> : '⏹'} Stop & make MoM</button>
        </div>
        <p className="hint" style={{ textAlign: 'center', margin: '4px 0 0' }}>You can minimise Chrome or lock the screen briefly — keep this tab open (don&apos;t swipe it away).</p>
      </div>
    );
  }

  return (
    <div className="card mom-rec-card">
      <div className="field">
        <label>Meeting with (client / company)</label>
        <input className="input" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} placeholder="e.g. Rajesh Patel — Texfab Industries" />
      </div>
      <div className="field">
        <label>What is the meeting about? (context — helps the AI)</label>
        <textarea className="textarea" style={{ minHeight: 70 }} value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} placeholder="e.g. Demo of card scanner and pricing discussion" />
      </div>
      <div className="field">
        <label>Title (optional)</label>
        <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Auto: Meeting with …" />
      </div>
      <button className="mom-start" onClick={start} disabled={busy}>
        <span className="mom-start-dot">{busy ? <span className="spinner" /> : '🎙️'}</span>
        Start recording
      </button>
      <p className="hint" style={{ textAlign: 'center', margin: 0 }}>Chrome will ask for microphone permission. Tell the client the meeting is being recorded.</p>
    </div>
  );
}

function MoMHome() {
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [search, setSearch] = useState('');
  const load = useCallback(() => apiFetch('/api/records?kind=meeting').then((d) => setItems(d.items)).catch(() => setItems([])), []);
  useEffect(() => {
    load();
    kick();
  }, [load]);

  const activeId = current()?.meeting;
  const groups = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = (items || [])
      .filter((m) => !s || [m.data.title, m.data.client, m.data.context, m.data.mom?.summary].join(' ').toLowerCase().includes(s))
      .sort((a, b) => new Date(b.data.date || b.created_at) - new Date(a.data.date || a.created_at));
    const g = [];
    const today = new Date().toDateString();
    list.forEach((m) => {
      const d = new Date(m.data.date || m.created_at);
      const label = (d.toDateString() === today ? 'Today · ' : '') + d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      if (!g.length || g[g.length - 1].label !== label) g.push({ label, items: [] });
      g[g.length - 1].items.push(m);
    });
    return g;
  }, [items, search]);

  return (
    <div className="mom-grid">
      <div>
        <h2 className="mom-h">🎙️ New meeting</h2>
        <Recorder onStarted={load} onStopped={(id) => router.push(`/mom/${id}`)} />
      </div>
      <div>
        <h2 className="mom-h">📋 Minutes of Meeting <span className="chip">{items?.length || 0}</span></h2>
        <input className="input mom-search" placeholder="🔍 Search by client, topic or words in the MoM…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {items === null && <div className="empty"><span className="spinner dark" /> Loading…</div>}
        {items?.length === 0 && <div className="empty">No meetings yet. Start your first recording.</div>}
        {groups.map((g) => (
          <div key={g.label}>
            <div className="mom-day">{g.label}</div>
            {g.items.map((m) => {
              let st = m.data.status || 'ready';
              if (st === 'recording' && m.id !== activeId) st = 'interrupted';
              const [lbl, cls] = STATUS[st] || STATUS.ready;
              return (
                <div key={m.id} className="mom-item" onClick={() => router.push(`/mom/${m.id}`)}>
                  <div className="mom-item-ic">{st === 'recording' ? '🔴' : '🤝'}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b>{m.data.mom?.title || m.data.title}</b>
                    <div className="hint">
                      {m.data.client ? `${m.data.client} · ` : ''}
                      {new Date(m.data.date || m.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} · {durationText(m.data.duration_ms)}
                    </div>
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      <span className={`chip ${cls}`}>{lbl}</span>
                      {m.data.mailed?.length > 0 && <span className="chip">✉️ mailed</span>}
                    </div>
                  </div>
                  <span className="mom-go">›</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="AI Minutes of Meeting" icon="🎙️" color="mom" showLang={false}>
      <MoMHome />
    </Shell>
  );
}
