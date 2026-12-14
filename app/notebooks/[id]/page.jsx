'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { fullDate } from '@/components/ui';
import { parseFile, addSource } from '@/lib/parse';
import Chat from '@/components/nb/Chat';
import Dashboard from '@/components/nb/Dashboard';
import Report from '@/components/nb/Report';
import MindMap from '@/components/nb/MindMap';
import Slides from '@/components/nb/Slides';

const KIND_ICON = { excel: '📊', csv: '📊', pdf: '📕', word: '📘', image: '🖼️', text: '📝', url: '🔗', paste: '📝' };
const TABS = [
  ['chat', '💬 Chat & Talk'],
  ['dashboard', '📊 Dashboard'],
  ['report', '📝 Report'],
  ['mindmap', '🧠 Mind Map'],
  ['slides', '🎞 Slides'],
];
const REPORT_STYLES = [
  ['briefing', 'Briefing document'],
  ['executive', 'Executive summary'],
  ['detailed', 'Detailed report'],
  ['study_guide', 'Study guide'],
  ['faq', 'FAQ'],
];

// keep one upload under the server's 4 MB request limit
function fitPayload(src) {
  const size = () => JSON.stringify(src).length;
  if (size() < 3_800_000) return { src, trimmed: false };
  let trimmed = false;
  while (size() > 3_800_000 && src.tables?.some((t) => t.rows.length > 50)) {
    src.tables = src.tables.map((t) => ({ ...t, rows: t.rows.slice(0, Math.floor(t.rows.length * 0.7)) }));
    trimmed = true;
  }
  if (size() > 3_800_000) {
    src.body = src.body.slice(0, 3_000_000);
    trimmed = true;
  }
  return { src, trimmed };
}

function Sources({ nb, sources, selected, setSelected, reload }) {
  const { toast } = useHub();
  const [jobs, setJobs] = useState([]); // {id,name,status,msg}
  const [drag, setDrag] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [link, setLink] = useState('');
  const [paste, setPaste] = useState({ name: '', text: '' });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const upd = (id, patch) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  const handleFiles = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    const newJobs = list.map((f) => ({ id: Math.random().toString(36).slice(2), name: f.name, status: 'reading', msg: 'Reading…', file: f }));
    setJobs((js) => [...newJobs, ...js]);
    for (const j of newJobs) {
      try {
        const parsed = await parseFile(j.file, (msg) => upd(j.id, { msg }));
        upd(j.id, { msg: 'Saving & indexing…' });
        const { src, trimmed } = fitPayload({ name: parsed.name, kind: parsed.kind, body: parsed.body, tables: parsed.tables, meta: parsed.meta });
        await addSource(nb, src);
        upd(j.id, { status: 'done', msg: trimmed ? 'Added (very large — first part kept)' : 'Added ✓' });
      } catch (e) {
        upd(j.id, { status: 'error', msg: e.message });
      }
    }
    await reload();
    setTimeout(() => setJobs((js) => js.filter((x) => x.status === 'error')), 4000);
  };

  const addLink = async () => {
    if (!link.trim()) return;
    setBusy(true);
    try {
      const d = await apiFetch('/api/notebooks/url', { body: { url: link } });
      await addSource(nb, { name: d.title, kind: 'url', body: d.text, meta: { url: d.url } });
      setLink('');
      setShowLink(false);
      await reload();
      toast('Web page added ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const addPaste = async () => {
    if (!paste.text.trim()) return;
    setBusy(true);
    try {
      await addSource(nb, { name: paste.name || 'Pasted text', kind: 'paste', body: paste.text });
      setPaste({ name: '', text: '' });
      setShowPaste(false);
      await reload();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const remove = async (s) => {
    if (!window.confirm(`Remove "${s.name}" from this notebook?`)) return;
    await apiFetch('/api/notebooks', { body: { op: 'delete_source', id: s.id } }).catch((e) => toast(e.message, 'error'));
    reload();
  };

  const allOn = sources.length > 0 && sources.every((s) => selected.has(s.id));

  return (
    <div className="card nb-sources">
      <div className="card-title" style={{ marginBottom: 10 }}>
        <h3>📚 Sources</h3>
        <span className="chip">{sources.length}</span>
      </div>
      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        style={{ minHeight: 130, padding: 16 }}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handleFiles(e.dataTransfer.files); }}
      >
        <input ref={fileRef} type="file" multiple hidden accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
        <div style={{ fontSize: '2rem' }}>⬆️</div>
        <b>Upload files</b>
        <div className="hint">PDF · Word · Excel · CSV · Photos · Text</div>
      </div>
      <div className="row" style={{ margin: '10px 0 14px' }}>
        <button className="btn btn-ghost btn-sm grow" onClick={() => { setShowLink((v) => !v); setShowPaste(false); }}>🔗 Web link</button>
        <button className="btn btn-ghost btn-sm grow" onClick={() => { setShowPaste((v) => !v); setShowLink(false); }}>📝 Paste text</button>
      </div>
      {showLink && (
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input grow" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
          <button className="btn btn-primary btn-sm" onClick={addLink} disabled={busy}>{busy ? <span className="spinner" /> : 'Add'}</button>
        </div>
      )}
      {showPaste && (
        <div style={{ marginBottom: 12 }}>
          <input className="input" style={{ marginBottom: 8 }} value={paste.name} onChange={(e) => setPaste({ ...paste, name: e.target.value })} placeholder="Title" />
          <textarea className="textarea" value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} placeholder="Paste any text here…" />
          <button className="btn btn-primary btn-sm btn-block" style={{ marginTop: 8 }} onClick={addPaste} disabled={busy}>Add text</button>
        </div>
      )}
      {jobs.map((j) => (
        <div key={j.id} className={`nb-job ${j.status}`}>
          {j.status === 'reading' ? <span className="spinner dark" /> : j.status === 'done' ? '✅' : '⚠️'}
          <div style={{ minWidth: 0 }}>
            <b>{j.name}</b>
            <div className="hint">{j.msg}</div>
          </div>
        </div>
      ))}
      {sources.length > 0 && (
        <label className="row" style={{ gap: 8, fontWeight: 700, cursor: 'pointer', margin: '6px 0 8px' }}>
          <input type="checkbox" className="ck" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(sources.map((s) => s.id)))} />
          Use all sources
        </label>
      )}
      <div className="nb-source-list">
        {sources.map((s) => {
          const info = s.tables?.length
            ? `${s.tables.length} sheet${s.tables.length > 1 ? 's' : ''} · ${s.tables.reduce((a, t) => a + t.rows, 0).toLocaleString('en-IN')} rows`
            : s.meta?.pages
            ? `${s.meta.pages} pages${s.meta.scanned ? ' · scanned' : ''}`
            : s.chars >= 1000 ? `${Math.round(s.chars / 1000)}k characters` : `${s.chars} characters`;
          return (
            <div key={s.id} className={`nb-source ${selected.has(s.id) ? 'on' : ''}`}>
              <input type="checkbox" className="ck" checked={selected.has(s.id)} onChange={() => setSelected((p) => { const n = new Set(p); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n; })} />
              <span className="ico">{KIND_ICON[s.kind] || '📄'}</span>
              <div style={{ minWidth: 0, flex: 1 }} title={s.preview}>
                <b>{s.name}</b>
                <div className="hint">{info}</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => remove(s)}>🗑</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Generator({ type, nb, ids, outputs, saveOutput, deleteOutput, tablesForDash, nbName, empty }) {
  const { toast } = useHub();
  const mine = outputs.filter((o) => o.data.type === type);
  const [currentId, setCurrentId] = useState(mine[0]?.id || null);
  const [busy, setBusy] = useState(false);
  const [opt, setOpt] = useState({ style: 'briefing', lang: 'en', instructions: '', count: 10, tone: 'professional business audience' });
  const current = mine.find((o) => o.id === currentId) || mine[0];

  const generate = async () => {
    setBusy(true);
    try {
      const d = await apiFetch('/api/notebooks/generate', { body: { nb, ids, type, options: opt } });
      const title = type === 'dashboard' ? d.spec?.title : d.title;
      const saved = await saveOutput({ type, title: title || type, payload: d, options: opt });
      setCurrentId(saved.id);
      toast('Ready ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const label = { dashboard: 'Dashboard', report: 'Report', mindmap: 'Mind Map', slides: 'Slides' }[type];
  const hint = {
    dashboard: 'Spreadsheets → live charts with filters. Documents → key numbers, charts and timeline.',
    report: 'A polished document from your sources — export to Word or PDF.',
    mindmap: 'Chapters → topics → points → details. Click to open each level.',
    slides: 'A designed presentation with speaker notes — download as PowerPoint.',
  }[type];

  return (
    <div>
      <div className="card nb-gen no-print">
        <div style={{ flex: 1, minWidth: 260 }}>
          <h3>{label}</h3>
          <div className="hint" style={{ fontSize: '0.98rem' }}>{hint}</div>
        </div>
        {type === 'report' && (
          <select className="select" style={{ width: 210 }} value={opt.style} onChange={(e) => setOpt({ ...opt, style: e.target.value })}>
            {REPORT_STYLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        )}
        {type === 'slides' && (
          <select className="select" style={{ width: 150 }} value={opt.count} onChange={(e) => setOpt({ ...opt, count: Number(e.target.value) })}>
            {[6, 8, 10, 12, 15, 20].map((n) => <option key={n} value={n}>{n} slides</option>)}
          </select>
        )}
        <select className="select" style={{ width: 140 }} value={opt.lang} onChange={(e) => setOpt({ ...opt, lang: e.target.value })}>
          <option value="en">English</option>
          <option value="hi">Hindi</option>
          <option value="gu">Gujarati</option>
        </select>
        <input className="input" style={{ flex: 2, minWidth: 260 }} value={opt.instructions} onChange={(e) => setOpt({ ...opt, instructions: e.target.value })} placeholder={type === 'slides' ? 'Style / focus, e.g. "make it professional for investors"' : 'Optional focus, e.g. "focus on sales by region"'} />
        <button className="btn btn-primary btn-lg" onClick={generate} disabled={busy || empty}>
          {busy ? <><span className="spinner" /> Creating…</> : `✨ ${mine.length ? 'Create new' : 'Create'} ${label}`}
        </button>
      </div>
      {mine.length > 1 && (
        <div className="row no-print" style={{ margin: '0 0 14px' }}>
          <span className="hint">Saved:</span>
          {mine.map((o) => (
            <span key={o.id} className="chip" style={{ cursor: 'pointer', background: o.id === current?.id ? 'var(--c1)' : undefined, color: o.id === current?.id ? '#fff' : undefined }} onClick={() => setCurrentId(o.id)}>
              {o.data.title?.slice(0, 32)} · {new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              <button className="chip-x" style={{ background: 'none', marginLeft: 4, color: 'inherit' }} onClick={(e) => { e.stopPropagation(); deleteOutput(o.id); }}>✕</button>
            </span>
          ))}
        </div>
      )}
      {busy && !current && <div className="card empty" style={{ padding: 60 }}><span className="spinner dark" style={{ width: 40, height: 40, borderWidth: 4 }} /><h3 style={{ marginTop: 16 }}>Reading your sources and creating the {label.toLowerCase()}…</h3></div>}
      {!busy && !current && (
        <div className="card empty" style={{ padding: 60 }}>
          <div style={{ fontSize: '3.5rem' }}>{{ dashboard: '📊', report: '📝', mindmap: '🧠', slides: '🎞' }[type]}</div>
          <h3 style={{ color: 'var(--ink)' }}>{empty ? 'Add a source first' : `Press “Create ${label}”`}</h3>
        </div>
      )}
      {current && (
        <div style={{ opacity: busy ? 0.5 : 1 }}>
          {type === 'dashboard' && <Dashboard data={current.data.payload} tables={tablesForDash} title={nbName} />}
          {type === 'report' && <Report report={current.data.payload} />}
          {type === 'mindmap' && <MindMap map={current.data.payload} />}
          {type === 'slides' && <Slides deck={current.data.payload} />}
        </div>
      )}
    </div>
  );
}

function NotebookPage() {
  const { id } = useParams();
  const { toast } = useHub();
  const [nbRec, setNbRec] = useState(null);
  const [sources, setSources] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [outputs, setOutputs] = useState([]);
  const [tab, setTab] = useState('chat');
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [overviewBusy, setOverviewBusy] = useState(false);
  const [editName, setEditName] = useState(false);

  const loadSources = useCallback(async () => {
    const d = await apiFetch('/api/notebooks', { body: { op: 'sources', nb: id } });
    setSources(d.items);
    setSelected((prev) => {
      const ids = d.items.map((s) => s.id);
      if (!prev.size) return new Set(ids);
      const n = new Set([...prev].filter((x) => ids.includes(x)));
      ids.forEach((x) => { if (!window.__nbKnown?.has(x)) n.add(x); });
      return n;
    });
    window.__nbKnown = new Set(d.items.map((s) => s.id));
    return d.items;
  }, [id]);

  const loadOutputs = useCallback(async () => {
    const d = await apiFetch('/api/records?kind=nb_output');
    setOutputs(d.items.filter((o) => o.data.notebook_id === id));
  }, [id]);

  useEffect(() => {
    window.__nbKnown = null;
    (async () => {
      try {
        const r = await apiFetch('/api/records?kind=notebook');
        const rec = r.items.find((x) => x.id === id);
        setNbRec(rec || null);
        await Promise.all([loadSources(), loadOutputs()]);
      } catch (e) {
        toast(e.message, 'error');
      }
      setLoading(false);
    })();
  }, [id, loadSources, loadOutputs, toast]);

  const ids = useMemo(() => [...selected], [selected]);
  const sig = useMemo(() => sources.map((s) => s.id).sort().join(','), [sources]);

  // overview (summary + suggested questions) refreshes when sources change
  useEffect(() => {
    if (!nbRec || !sources.length || overviewBusy) return;
    if (nbRec.data.overview && nbRec.data.overviewSig === sig) return;
    (async () => {
      setOverviewBusy(true);
      try {
        const ov = await apiFetch('/api/notebooks/generate', { body: { nb: id, ids: null, type: 'overview' } });
        const data = { ...nbRec.data, overview: ov, overviewSig: sig };
        if (!nbRec.data.renamed && ov.title && /^(untitled|new notebook)/i.test(nbRec.data.name || '')) data.name = ov.title;
        const saved = await apiFetch('/api/records', { body: { kind: 'notebook', id, data } });
        setNbRec(saved.item);
      } catch {}
      setOverviewBusy(false);
    })();
  }, [sig, nbRec]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab !== 'dashboard') return;
    apiFetch('/api/notebooks', { body: { op: 'tables', nb: id, ids } }).then((d) => setTables(d.tables)).catch(() => {});
  }, [tab, id, ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveOutput = async (data) => {
    const d = await apiFetch('/api/records', { body: { kind: 'nb_output', data: { ...data, notebook_id: id } } });
    await loadOutputs();
    return d.item;
  };
  const deleteOutput = async (oid) => {
    await apiFetch(`/api/records?id=${oid}`, { method: 'DELETE' });
    loadOutputs();
  };

  const rename = async (name) => {
    setEditName(false);
    if (!name.trim() || name === nbRec.data.name) return;
    const saved = await apiFetch('/api/records', { body: { kind: 'notebook', id, data: { ...nbRec.data, name: name.trim(), renamed: true } } });
    setNbRec(saved.item);
  };

  if (loading) return <div className="loading-screen"><span className="spinner dark" style={{ width: 40, height: 40 }} /></div>;
  if (!nbRec) return <div className="card empty" style={{ padding: 60 }}>Notebook not found. <Link href="/notebooks" style={{ color: 'var(--c1)', fontWeight: 800 }}>Back</Link></div>;

  const name = nbRec.data.name || 'Untitled notebook';
  const ov = nbRec.data.overview;

  return (
    <>
      <div className="nb-hero no-print">
        <div style={{ minWidth: 0 }}>
          <Link href="/notebooks" style={{ color: 'rgba(255,255,255,.85)', fontWeight: 700 }}>← All notebooks</Link>
          {editName ? (
            <input className="input" autoFocus defaultValue={name} onBlur={(e) => rename(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename(e.target.value)} style={{ fontSize: '1.8rem', fontWeight: 800, marginTop: 6 }} />
          ) : (
            <h1 onClick={() => setEditName(true)} title="Click to rename">{name} <span style={{ fontSize: '1rem', opacity: 0.7 }}>✎</span></h1>
          )}
          <div style={{ opacity: 0.9 }}>{sources.length} sources · {selected.size} selected · {overviewBusy ? 'updating overview…' : `created ${fullDate(nbRec.created_at)}`}</div>
        </div>
      </div>
      <div className="nb-grid">
        <div className="no-print">
          <Sources nb={id} sources={sources} selected={selected} setSelected={setSelected} reload={loadSources} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="tabs big-tabs no-print" style={{ marginBottom: 18 }}>
            {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {!sources.length && tab === 'chat' ? (
            <div className="card empty" style={{ padding: 70 }}>
              <div style={{ fontSize: '4rem' }}>📚</div>
              <h2 style={{ color: 'var(--ink)' }}>Upload your first source</h2>
              <p style={{ fontSize: '1.1rem' }}>Drop a PDF, Word file, Excel sheet or photo on the left. The AI reads it and you can chat, build a dashboard, report, mind map or slides.</p>
            </div>
          ) : tab === 'chat' ? (
            <div className="card" style={{ padding: 20 }}>
              <Chat nb={id} ids={ids} overview={ov} notebookName={name} />
            </div>
          ) : (
            <Generator key={tab} type={tab} nb={id} ids={ids} outputs={outputs} saveOutput={saveOutput} deleteOutput={deleteOutput} tablesForDash={tables} nbName={name} empty={!selected.size} />
          )}
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Shell title="AI Notebooks" icon="🧠" color="notebooks" showLang={false}>
      <NotebookPage />
    </Shell>
  );
}
