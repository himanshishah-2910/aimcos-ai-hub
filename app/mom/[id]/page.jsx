'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { blobToBase64, durationText, fileBase, meetingDate, momDocxBlob, momHtml, momText, phaseLabel, printPdf, sections } from '@/components/mom/momExport';
import { current, flush, queueInfo, saveBlob, subscribe } from '@/lib/momrec';

const LANGS = { en: 'English', hi: 'हिंदी', gu: 'ગુજરાતી' };
const GRID_COLORS = { Needs: '#ecfdf5', Interests: '#eff6ff', Concerns: '#fef2f2', Expectations: '#fffbeb', Client: '#fff7ed' };
const ICONS = { story: '📖', summary: '📝', purpose: '🎯', participants: '👥', analysis: '🔎', sides: '🗣', direction: '🧭', discussion: '💬', decisions: '✔️', actions: '✅', open: '❓', next: '📅' };

function EditModal({ m, onClose, onSave }) {
  const [f, setF] = useState({ title: m.title || '', client: m.client || '', context: m.context || '', date: (m.date || new Date().toISOString()).slice(0, 16) });
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <h2 style={{ marginTop: 0 }}>✏️ Meeting details</h2>
        <div className="field"><label>Title</label><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <div className="field"><label>Meeting with</label><input className="input" value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} /></div>
        <div className="field"><label>Date & time</label><input className="input" type="datetime-local" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
        <div className="field"><label>Context — what the meeting is about</label><textarea className="textarea" style={{ minHeight: 100 }} value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} /></div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={() => onSave({ ...f, date: new Date(f.date).toISOString() })}>💾 Save</button>
        </div>
      </div>
    </div>
  );
}

function MeetingPage() {
  const { id } = useParams();
  const router = useRouter();
  const { toast } = useHub();
  const [rec, setRec] = useState(null);
  const [missing, setMissing] = useState(false);
  const [stored, setStored] = useState(null);
  const [phase, setPhase] = useState('');
  const [edit, setEdit] = useState(false);
  const [instr, setInstr] = useState('');
  const [lang, setLang] = useState('en');
  const [busy, setBusy] = useState('');
  const [to, setTo] = useState('');
  const [us, setUs] = useState('AIMCOS');
  const [, force] = useState(0);
  const started = useRef(false);
  const recRef = useRef(null);
  recRef.current = rec;

  useEffect(() => subscribe(() => force((x) => x + 1)), []);
  useEffect(() => {
    apiFetch('/api/settings').then((d) => d.values?.company_name && setUs(d.values.company_name)).catch(() => {});
  }, []);

  const save = useCallback(async (data) => {
    const r = recRef.current;
    const d = await apiFetch('/api/records', { body: { kind: 'meeting', id: r.id, data } });
    setRec(d.item);
    return d.item;
  }, []);

  const loadStored = useCallback(async () => {
    const d = await apiFetch(`/api/mom/parts?meeting=${id}&list=1`).catch(() => ({ items: [] }));
    const c = { a: 0, t: 0, c: 0, words: 0 };
    d.items.forEach((x) => (c[x.kind] = (c[x.kind] || 0) + 1));
    setStored(c);
    return c;
  }, [id]);

  const generate = useCallback(
    async (opts = {}) => {
      const r = recRef.current;
      setBusy('gen');
      try {
        const d = await apiFetch('/api/mom/generate', {
          body: { meeting: r.id, info: { title: r.data.title, client: r.data.client, context: r.data.context, date: meetingDate(r.data) }, instructions: opts.instructions || '', lang: opts.lang || r.data.mom_lang || 'en' },
        });
        await save({ ...r.data, status: 'ready', mom: d.mom, mom_lang: opts.lang || r.data.mom_lang || 'en', mom_at: d.generated_at, minutes: d.minutes, error: '' });
        toast('Minutes of Meeting ready ✓', 'ok');
      } catch (e) {
        await save({ ...r.data, status: 'error', error: e.message }).catch(() => {});
        toast(e.message, 'error');
      }
      setBusy('');
    },
    [save, toast]
  );

  // finish: upload what is left on this device, then write the MoM
  const finish = useCallback(async () => {
    started.current = true;
    const r = recRef.current;
    if (r.data.status !== 'processing') await save({ ...r.data, status: 'processing' });
    setPhase('upload');
    const ok = await flush(r.id, 180000);
    if (!ok) {
      setPhase('');
      toast('Some audio is still on this device (no internet?). It will upload by itself — press “Make MoM now” to use what is saved.', 'error');
      return;
    }
    const c = await loadStored();
    const est = (c.t || 0) * 30000;
    if (est > (recRef.current.data.duration_ms || 0) + 20000) await save({ ...recRef.current.data, duration_ms: est });
    setPhase('');
    await generate();
  }, [save, generate, loadStored, toast]);

  useEffect(() => {
    apiFetch('/api/records?kind=meeting')
      .then((d) => {
        const r = d.items.find((x) => x.id === id);
        if (!r) return setMissing(true);
        setRec(r);
        setLang(r.data.mom_lang || 'en');
        loadStored();
      })
      .catch(() => setMissing(true));
  }, [id, loadStored]);

  useEffect(() => {
    if (!rec || started.current) return;
    if (rec.data.status === 'processing' && current()?.meeting !== id) {
      started.current = true;
      finish();
    }
  }, [rec, id, finish]);

  if (missing) return <div className="empty">Meeting not found. <a href="/mom">Back to meetings</a></div>;
  if (!rec) return <div className="empty"><span className="spinner dark" /> Loading…</div>;

  const m = rec.data;
  const recordingHere = current()?.meeting === id;
  const interrupted = m.status === 'recording' && !recordingHere;
  const q = queueInfo(id);
  const mom = m.mom;

  const dlTranscript = async (kind) => {
    setBusy(kind);
    try {
      let text = '';
      if (kind === 'c') {
        const d = await apiFetch('/api/mom/clean', { body: { meeting: id, info: { client: m.client, context: m.context } } });
        text = d.text;
      } else {
        const d = await apiFetch(`/api/mom/parts?meeting=${id}&kind=t`);
        const ts = (i) => { const sec = i * 30; return `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
        text = d.items.filter((x) => x.data.trim()).map((x) => `[${ts(x.idx)}] ${x.data.trim()}`).join('\n');
      }
      if (!text.trim()) throw new Error('No transcript saved yet');
      saveBlob(new Blob([`${m.title}\n${meetingDate(m)}${m.client ? ` · With: ${m.client}` : ''}\n\n${text}`], { type: 'text/plain;charset=utf-8' }), `${fileBase(m)} - ${kind === 'c' ? 'transcript (AI cleaned)' : 'transcript'}.txt`);
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy('');
  };

  const dlWord = async () => {
    setBusy('word');
    try {
      saveBlob(await momDocxBlob(m, us), `${fileBase(m)}.docx`);
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy('');
  };

  const sendMail = async (e) => {
    e?.preventDefault();
    if (!to.trim()) return;
    setBusy('mail');
    try {
      const blob = await momDocxBlob(m, us);
      const intro = `Dear ${m.client ? m.client.split(/[—,-]/)[0].trim() : 'Sir/Madam'},\n\nThank you for your time. Please find below the minutes of our meeting${m.date ? ` on ${new Date(m.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. The Word copy is attached.`;
      await apiFetch('/api/mom/send', {
        body: {
          to: to.trim(),
          subject: `Minutes of Meeting — ${mom.title || m.title}`,
          html: momHtml(m, us, { intro }),
          text: `${intro}\n\n${momText(m, us)}`,
          attachment: { name: `${fileBase(m)}.docx`, content: await blobToBase64(blob) },
        },
      });
      await save({ ...m, mailed: [...(m.mailed || []), { to: to.trim(), at: new Date().toISOString() }] });
      toast(`MoM sent to ${to.trim()} ✓`, 'ok');
      setTo('');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy('');
  };

  const toggleAction = (i) => {
    const items = [...(mom.action_items || [])];
    items[i] = { ...items[i], done: !items[i].done };
    save({ ...m, mom: { ...mom, action_items: items } }).catch((e) => toast(e.message, 'error'));
  };

  const del = async () => {
    if (!confirm('Delete this meeting, its audio and transcript? This cannot be undone.')) return;
    await apiFetch(`/api/mom/parts?meeting=${id}`, { method: 'DELETE' }).catch(() => {});
    await apiFetch(`/api/records?id=${id}`, { method: 'DELETE' });
    router.push('/mom');
  };

  return (
    <div className="mom-detail">
      <div className="mom-head">
        <div style={{ minWidth: 0 }}>
          <a className="hint" href="/mom">← All meetings</a>
          <h1>{mom?.title || m.title}</h1>
          <div className="mom-meta">
            📅 {meetingDate(m)} · ⏱ {durationText(m.duration_ms)}
            {m.client && <> · 🤝 {m.client}</>}
          </div>
          {m.context && <div className="mom-meta" style={{ opacity: 0.85 }}>🧩 {m.context}</div>}
        </div>
        <div className="row">
          <button className="btn btn-soft" onClick={() => setEdit(true)}>✏️ Edit details</button>
          <button className="btn btn-ghost" onClick={del}>🗑</button>
        </div>
      </div>

      {recordingHere && <div className="mom-banner">🔴 This meeting is still recording. <a href="/mom">Go to the recorder</a> to stop it.</div>}

      {(interrupted || m.status === 'error' || (m.status === 'processing' && !phase && !busy)) && (
        <div className="mom-banner warn">
          <div>
            {interrupted ? <b>The recording stopped unexpectedly (tab closed, phone or internet). Everything saved up to that point is safe.</b> : m.status === 'error' ? <b>{m.error || 'The MoM could not be written.'}</b> : <b>The MoM is not written yet.</b>}
            <div className="hint" style={{ marginTop: 4 }}>
              Saved: {stored ? `${Math.round((stored.t * 30) / 60)} min transcribed` : '…'}
              {q.pending > 0 && ` · ${q.pending} piece(s) still on this device`}
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => finish()} disabled={!!busy || !!phase}>✨ Make MoM now</button>
        </div>
      )}

      {(phase === 'upload' || busy === 'gen') && (
        <div className="card mom-working">
          <span className="spinner dark" />
          <div>
            <b>{phase === 'upload' ? 'Uploading the last part of the audio…' : 'AI is writing the Minutes of Meeting…'}</b>
            <div className="hint">{phase === 'upload' ? `${q.pending} piece(s) left` : 'Usually 10–40 seconds, longer for long meetings'}</div>
          </div>
        </div>
      )}

      {mom && (
        <div className="mom-body">
          <div className="mom-sections">
            {sections(mom, us).map((s) => (
              <div key={s.key} className={`card mom-sec mom-sec-${s.key}`}>
                <h3>{ICONS[s.key]} {s.title}</h3>
                {s.text && <p>{s.text}</p>}
                {s.list && <ul>{s.list.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                {s.grid && (
                  <div className={`mom-boxes n${s.grid.filter(([, l]) => l.length).length}`}>
                    {s.grid.filter(([, l]) => l.length).map(([h, l]) => (
                      <div key={h} style={{ background: GRID_COLORS[h] || '#eef2ff' }}>
                        <b>{h}</b>
                        <ul>{l.map((x, i) => <li key={i}>{x}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                )}
                {s.story && (
                  <div className="mom-story">
                    {s.story.map((x, i) => (
                      <div key={i}><b>{phaseLabel(x)}</b> — {x.text}</div>
                    ))}
                  </div>
                )}
                {s.topics && s.topics.map((t, i) => (
                  <div key={i} className="mom-topic"><b>{t.topic}</b><ul>{(t.points || []).map((x, j) => <li key={j}>{x}</li>)}</ul></div>
                ))}
                {s.actions && (
                  <div className="mom-actions">
                    {s.actions.map((x, i) => (
                      <label key={i} className={x.done ? 'done' : ''}>
                        <input type="checkbox" checked={!!x.done} onChange={() => toggleAction(mom.action_items.indexOf(x))} />
                        <span>{x.task}</span>
                        <small>{[x.owner, x.due].filter(Boolean).join(' · ')}</small>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {mom.sentiment && (
              <div className="card mom-sec">
                <h3>🌡 Overall mood</h3>
                <span className={`chip ${mom.sentiment === 'Positive' ? 'chip-ok' : mom.sentiment === 'Negative' ? 'chip-bad' : 'chip-warn'}`} style={{ fontSize: '1rem' }}>{mom.sentiment}</span>
                {mom.sentiment_reason && <p style={{ marginBottom: 0 }}>{mom.sentiment_reason}</p>}
              </div>
            )}
          </div>

          <div className="mom-side">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>⬇ Downloads</h3>
              <p className="hint" style={{ marginTop: -4 }}>🔒 Audio is not saved — only the transcript.</p>
              <div className="mom-dl">
                <button className="btn btn-soft" onClick={dlWord} disabled={!!busy}>{busy === 'word' ? <span className="spinner dark" /> : '📄'} MoM (Word)</button>
                <button className="btn btn-soft" onClick={() => { try { printPdf(m, us); } catch (e) { toast(e.message, 'error'); } }}>🖨 MoM (PDF)</button>
                <button className="btn btn-soft" onClick={() => dlTranscript('t')} disabled={!!busy}>{busy === 't' ? <span className="spinner dark" /> : '📃'} Transcript</button>
                <button className="btn btn-soft" onClick={() => dlTranscript('c')} disabled={!!busy}>{busy === 'c' ? <span className="spinner dark" /> : '✨'} AI-cleaned transcript</button>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>✉️ Send MoM by e-mail</h3>
              <form className="row" onSubmit={sendMail} style={{ flexWrap: 'nowrap' }}>
                <input className="input grow" type="text" inputMode="email" placeholder="client@company.com" value={to} onChange={(e) => setTo(e.target.value)} />
                <button className="btn btn-primary" disabled={busy === 'mail' || !to.trim()}>{busy === 'mail' ? <span className="spinner" /> : 'Send ↵'}</button>
              </form>
              <p className="hint" style={{ marginBottom: 0 }}>Goes from your Gmail with the MoM in the mail and the Word file attached. Several addresses: separate with commas.</p>
              {m.mailed?.length > 0 && (
                <div className="hint" style={{ marginTop: 8 }}>
                  {m.mailed.map((x, i) => <div key={i}>✓ Sent to {x.to} · {new Date(x.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>)}
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>✨ Re-write with AI</h3>
              <div className="field">
                <label>Extra context or instructions (optional)</label>
                <textarea className="textarea" style={{ minHeight: 90 }} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="e.g. The client is Texfab; focus on pricing and next steps. Keep it shorter." />
              </div>
              <div className="row">
                <select className="select" value={lang} onChange={(e) => setLang(e.target.value)} style={{ maxWidth: 160 }}>
                  {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button className="btn btn-primary grow" onClick={() => generate({ instructions: instr, lang })} disabled={!!busy || !!phase}>{busy === 'gen' ? <span className="spinner" /> : '✨'} Re-write MoM</button>
              </div>
              {m.mom_at && <p className="hint" style={{ marginBottom: 0 }}>Last written {new Date(m.mom_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} from {m.minutes || 0} min of transcript.</p>}
            </div>
          </div>
        </div>
      )}

      {edit && (
        <EditModal
          m={m}
          onClose={() => setEdit(false)}
          onSave={async (f) => {
            await save({ ...m, ...f });
            setEdit(false);
            toast('Saved ✓ — press “Re-write MoM” to use the new context', 'ok');
          }}
        />
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="AI Minutes of Meeting" icon="🎙️" color="mom" showLang={false}>
      <MeetingPage />
    </Shell>
  );
}
