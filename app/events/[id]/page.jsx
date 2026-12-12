'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { fullDate } from '@/components/ui';

/* ---------------- helpers ---------------- */
const digits = (s = '') => String(s).replace(/\D/g, '');
const fmtPhone = (p = '') => {
  const d = digits(p);
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
  return p;
};
function matches(a, q) {
  if (!q) return true;
  const s = q.trim().toLowerCase();
  const qd = digits(s);
  if (qd.length >= 3 && digits(a.phone).includes(qd)) return true;
  return (a.name || '').toLowerCase().includes(s) || (a.email || '').toLowerCase().includes(s);
}
// Same person = same name + number + email (number compared on last 10 digits, name/email ignore case & spaces)
const personKey = (a) =>
  `${String(a.name || '').trim().replace(/\s+/g, ' ').toLowerCase()}|${digits(a.phone).slice(-10)}|${String(a.email || '').trim().toLowerCase()}`;

// Duplicate = same person appears more than once (highlighted only, never removed)
function dupIds(people) {
  const groups = {};
  for (const a of people) {
    const k = personKey(a);
    (groups[k] = groups[k] || []).push(a.id);
  }
  const out = new Set();
  Object.values(groups).forEach((ids) => ids.length > 1 && ids.forEach((id) => out.add(id)));
  return out;
}
const DupChip = () => <span className="chip chip-bad" style={{ fontWeight: 800 }}>⚠ DUPLICATE</span>;

function fill(t, a, ev) {
  return String(t || '')
    .replace(/\{\{\s*name\s*\}\}/gi, (a?.name || '').split(' ')[0] || 'there')
    .replace(/\{\{\s*full_?name\s*\}\}/gi, a?.name || '')
    .replace(/\{\{\s*event\s*\}\}/gi, ev?.name || '')
    .replace(/\{\{\s*date\s*\}\}/gi, ev?.date ? new Date(ev.date).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' }) : '')
    .replace(/\{\{\s*venue\s*\}\}/gi, ev?.venue || '');
}
const toB64 = (file) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });

const NAME_RE = /^(full\s*name|name|participant|attendee|candidate|student|નામ|नाम)/i;
const NAME_RE2 = /name|નામ|नाम/i;
const PHONE_RE = /phone|mobile|contact|whats\s*app|number|mob\.?|cell|ફોન|મોબાઇલ|मोबाइल|फ़ोन/i;
const EMAIL_RE = /e-?mail|mail\s*id/i;

/* ---------------- sheet import ---------------- */
function ImportModal({ event, people = [], onClose, onDone }) {
  const existing = people.length;
  const { toast } = useHub();
  const [sheet, setSheet] = useState(null); // {headers, rows, fileName}
  const [map, setMap] = useState({ name: -1, phone: -1, email: -1 });
  const [busy, setBusy] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(existing > 0);
  const fileRef = useRef(null);

  const read = async (file) => {
    if (!file) return;
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).filter((r) => r.some((c) => String(c).trim()));
      if (raw.length < 2) return toast('The sheet looks empty', 'error');
      const hIdx = raw.findIndex((r) => r.filter((c) => String(c).trim()).length >= 2);
      const headers = raw[hIdx].map((h, i) => String(h).trim() || `Column ${i + 1}`);
      const rows = raw.slice(hIdx + 1);
      const find = (re, avoid = -1) => headers.findIndex((h, i) => i !== avoid && re.test(h));
      let name = find(NAME_RE);
      if (name < 0) name = headers.findIndex((h) => NAME_RE2.test(h) && !/company|firm|organi|business/i.test(h));
      const phone = find(PHONE_RE, name);
      const email = find(EMAIL_RE);
      setMap({ name, phone, email });
      setSheet({ headers, rows, fileName: file.name });
    } catch (e) {
      toast('Could not read this file: ' + e.message, 'error');
    }
  };

  const doImport = async () => {
    if (map.name < 0 && map.phone < 0) return toast('Choose at least the Name or Phone column', 'error');
    setBusy(true);
    try {
      const rows = sheet.rows.map((r) => {
        const extra = {};
        sheet.headers.forEach((h, i) => {
          if (i !== map.name && i !== map.phone && i !== map.email && String(r[i] ?? '').trim()) extra[h] = String(r[i]).trim();
        });
        return {
          name: map.name >= 0 ? String(r[map.name] ?? '').trim() : '',
          phone: map.phone >= 0 ? String(r[map.phone] ?? '').trim() : '',
          email: map.email >= 0 ? String(r[map.email] ?? '').trim() : '',
          extra,
        };
      });
      const d = await apiFetch('/api/events', { body: { op: 'import', eventId: event.id, rows, mode: onlyMissing ? 'missing' : 'all' } });
      const parts = [`${d.added} people added`];
      if (d.already) parts.push(`${d.already} were already in the event`);
      if (d.empty) parts.push(`${d.empty} blank rows ignored`);
      toast(parts.join(' · ') + ' ✓', 'ok');
      onDone();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const Sel = ({ k, label }) => (
    <div className="field" style={{ margin: 0 }}>
      <label>{label}</label>
      <select className="select" value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>
        <option value={-1}>— not in sheet —</option>
        {sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </select>
    </div>
  );

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal theme-events" style={{ maxWidth: 1000 }}>
        <div className="card-title">
          <h2 style={{ fontSize: '1.6rem' }}>📤 Upload registration sheet</h2>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>✕</button>
        </div>
        {!sheet ? (
          <div className="dropzone" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); read(e.dataTransfer.files?.[0]); }}>
            <input ref={fileRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => read(e.target.files?.[0])} />
            <div style={{ fontSize: '3rem' }}>📊</div>
            <b style={{ fontSize: '1.2rem' }}>Drop the Excel / CSV file here or click to choose</b>
            <div className="hint">Google Form responses, Excel registration lists — any sheet with a header row</div>
          </div>
        ) : (
          <>
            <div className="test-msg ok" style={{ marginBottom: 18 }}>✓ {sheet.fileName} — {sheet.rows.length} rows, {sheet.headers.length} columns found. Check the columns below.</div>
            <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr', marginBottom: 18 }}>
              <Sel k="name" label="Name column" />
              <Sel k="phone" label="Phone / Mobile column" />
              <Sel k="email" label="Email column" />
            </div>
            <div className="section-label">Preview (first 6 rows)</div>
            <div className="table-wrap" style={{ marginBottom: 18 }}>
              <table className="leads">
                <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Other details kept</th></tr></thead>
                <tbody>
                  {sheet.rows.slice(0, 6).map((r, i) => (
                    <tr key={i}>
                      <td><b>{map.name >= 0 ? r[map.name] : '—'}</b></td>
                      <td>{map.phone >= 0 ? r[map.phone] : '—'}</td>
                      <td>{map.email >= 0 ? r[map.email] : '—'}</td>
                      <td className="hint">{sheet.headers.filter((_, j) => j !== map.name && j !== map.phone && j !== map.email).slice(0, 3).join(', ')}{sheet.headers.length > 6 ? '…' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {existing > 0 && onlyMissing && (() => {
              const have = {};
              people.forEach((a) => { const k = personKey(a); have[k] = (have[k] || 0) + 1; });
              let fresh = 0;
              let common = 0;
              let blank = 0;
              sheet.rows.forEach((r) => {
                const row = { name: map.name >= 0 ? r[map.name] : '', phone: map.phone >= 0 ? r[map.phone] : '', email: map.email >= 0 ? r[map.email] : '' };
                if (!String(row.name).trim() && !digits(row.phone) && !String(row.email).trim()) return blank++;
                const k = personKey(row);
                if (have[k] > 0) { have[k]--; common++; } else fresh++;
              });
              return (
                <div className="import-summary">
                  <div><b>{sheet.rows.length}</b><span>rows in sheet</span></div>
                  <div className="new"><b>{fresh}</b><span>new — will be added</span></div>
                  <div className="old"><b>{common}</b><span>already in event — left out</span></div>
                  {blank > 0 && <div><b>{blank}</b><span>blank rows</span></div>}
                </div>
              );
            })()}
            {existing > 0 && (
              <label className="rcard" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', marginBottom: 16, background: onlyMissing ? '#ecfdf5' : '#fff' }}>
                <input type="checkbox" className="ck" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} style={{ marginTop: 3 }} />
                <div>
                  <b>Add only people who are not already in this event</b> (recommended when uploading the same or an updated sheet again)
                  <div className="hint">This event already has {existing} people. People with the same name + number + email (even if written a little differently) are left out. Untick to add every row as new.</div>
                </div>
              </label>
            )}
            <div className="row">
              <button className="btn btn-ghost" onClick={() => setSheet(null)} disabled={busy}>Choose another file</button>
              <button className="btn btn-primary btn-lg grow" onClick={doImport} disabled={busy}>
                {busy ? <span className="spinner" /> : '✓'} {onlyMissing && existing > 0 ? `Check ${sheet.rows.length} rows & add missing` : `Import ${sheet.rows.length} people`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AddPersonForm({ event, onDone, markPresent = false, compact = false }) {
  const { toast } = useHub();
  const [p, setP] = useState({ name: '', phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!p.name.trim() && !p.phone.trim()) return toast('Enter a name or phone number', 'error');
    setBusy(true);
    try {
      const r = await apiFetch('/api/events', { body: { op: 'import', eventId: event.id, rows: [p], source: 'spot' } });
      if (!r.added) toast('Could not add — enter a name or number', 'error');
      else {
        toast(`${p.name || p.phone} added${markPresent ? ' and marked present' : ''} ✓`, 'ok');
        setP({ name: '', phone: '', email: '' });
      }
      await onDone(markPresent ? p : null);
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  return (
    <div className="row" style={{ alignItems: 'flex-end' }}>
      <div className="field grow" style={{ margin: 0 }}>
        {!compact && <label>Name</label>}
        <input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Full name" />
      </div>
      <div className="field grow" style={{ margin: 0 }}>
        {!compact && <label>Phone</label>}
        <input className="input" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} placeholder="Mobile number" inputMode="tel" />
      </div>
      <div className="field grow" style={{ margin: 0 }}>
        {!compact && <label>Email</label>}
        <input className="input" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} placeholder="Email (optional)" />
      </div>
      <button className="btn btn-primary" onClick={add} disabled={busy}>{busy ? <span className="spinner" /> : '➕'} {markPresent ? 'Add & mark present' : 'Add'}</button>
    </div>
  );
}

/* ---------------- tabs ---------------- */
function Registrations({ event, people, reload, setPeople }) {
  const { toast } = useHub();
  const [q, setQ] = useState('');
  const [onlyDup, setOnlyDup] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const dups = useMemo(() => dupIds(people), [people]);
  const shown = people.filter((a) => matches(a, q) && (!onlyDup || dups.has(a.id)));

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = people.map((a, i) => ({
      '#': i + 1,
      Name: a.name,
      Phone: a.phone,
      Email: a.email,
      Attended: a.attended ? 'Yes' : 'No',
      Duplicate: dups.has(a.id) ? 'Yes' : '',
      'Attended at': a.attended_at ? fullDate(a.attended_at) : '',
      ...Object.fromEntries(Object.entries(a.mails || {}).map(([k, v]) => [`Mail: ${k}`, fullDate(v)])),
      ...a.extra,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    XLSX.writeFile(wb, `${event.name.replace(/[^\w\s-]/g, '').trim()} - Attendance.xlsx`);
  };

  const remove = async (a) => {
    if (!window.confirm(`Remove ${a.name || a.phone} from this event?`)) return;
    await apiFetch('/api/events', { body: { op: 'delete', ids: [a.id] } }).catch((e) => toast(e.message, 'error'));
    setPeople((list) => list.filter((x) => x.id !== a.id));
  };

  return (
    <>
      <div className="toolbar" style={{ marginTop: 0 }}>
        <div className="row">
          <input className="input" style={{ width: 420, fontSize: '1.1rem' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Search name, number or email" />
          <span className="chip" style={{ fontSize: '1rem', padding: '9px 14px' }}>{people.length} entries</span>
          {dups.size > 0 && (
            <button className={`btn btn-sm ${onlyDup ? 'btn-red' : 'btn-ghost'}`} style={!onlyDup ? { borderColor: '#fca5a5', color: '#b91c1c' } : {}} onClick={() => setOnlyDup((v) => !v)}>
              ⚠ {dups.size} duplicates {onlyDup ? '— show all' : '— show'}
            </button>
          )}
        </div>
        <div className="row">
          <button className="btn btn-primary btn-lg" onClick={() => setShowImport(true)}>📤 Upload Sheet</button>
          <button className="btn btn-soft btn-lg" onClick={() => setShowAdd((v) => !v)}>➕ Add Person</button>
          <button className="btn btn-ghost btn-lg" onClick={exportExcel} disabled={!people.length}>⬇ Excel</button>
        </div>
      </div>
      {showAdd && <div className="card" style={{ marginBottom: 18 }}><AddPersonForm event={event} onDone={reload} /></div>}
      {people.length === 0 ? (
        <div className="card empty" style={{ padding: 60 }}>
          <div style={{ fontSize: '3.5rem' }}>📊</div>
          <h2 style={{ color: 'var(--ink)' }}>Upload your registration sheet</h2>
          <p style={{ fontSize: '1.1rem' }}>Excel or CSV — names, numbers and all other details are picked up automatically.</p>
          <button className="btn btn-primary btn-lg" onClick={() => setShowImport(true)}>📤 Upload Sheet</button>
        </div>
      ) : (
        <div className="table-wrap card" style={{ padding: 0 }}>
          <table className="leads">
            <thead><tr><th>#</th><th>Name</th><th>Phone</th><th>Email</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {shown.map((a, i) => (
                <tr key={a.id} className={dups.has(a.id) ? 'dup-row' : ''}>
                  <td className="hint">{i + 1}</td>
                  <td><div className="lead-name" style={{ fontSize: '1.15rem' }}>{a.name || '—'}</div>{a.source === 'spot' && <span className="chip">walk-in</span>} {dups.has(a.id) && <DupChip />}</td>
                  <td style={{ fontWeight: 700, fontSize: '1.05rem' }}>{fmtPhone(a.phone) || '—'}</td>
                  <td>{a.email || <span className="hint">—</span>}</td>
                  <td>{a.attended ? <span className="chip chip-ok">✓ Present</span> : <span className="chip" style={{ background: '#f3f4f6', color: '#6b7280' }}>Not yet</span>}</td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => remove(a)}>🗑</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showImport && <ImportModal event={event} people={people} onClose={() => setShowImport(false)} onDone={reload} />}
    </>
  );
}

function Attendance({ event, people, setPeople, reload }) {
  const { toast } = useHub();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [saving, setSaving] = useState({}); // id -> 'saving' | 'saved' | 'error'
  const [walkin, setWalkin] = useState(false);
  const inputRef = useRef(null);
  const present = people.filter((a) => a.attended).length;
  const dups = useMemo(() => dupIds(people), [people]);

  let shown = people.filter((a) => matches(a, q));
  if (filter === 'present') shown = shown.filter((a) => a.attended);
  if (filter === 'absent') shown = shown.filter((a) => !a.attended);
  shown = shown.slice(0, 100);

  const toggle = async (a) => {
    const val = !a.attended;
    setPeople((list) => list.map((x) => (x.id === a.id ? { ...x, attended: val, attended_at: val ? new Date().toISOString() : null } : x)));
    setSaving((s) => ({ ...s, [a.id]: 'saving' }));
    try {
      await apiFetch('/api/events', { body: { op: 'mark', ids: [a.id], val } });
      setSaving((s) => ({ ...s, [a.id]: 'saved' }));
      if (val && q) {
        setQ('');
        inputRef.current?.focus();
      }
    } catch (e) {
      setPeople((list) => list.map((x) => (x.id === a.id ? { ...x, attended: !val } : x)));
      setSaving((s) => ({ ...s, [a.id]: 'error' }));
      toast('Not saved: ' + e.message, 'error');
    }
  };

  const pending = Object.values(saving).filter((v) => v === 'saving').length;

  const afterWalkin = async (p) => {
    const list = await reload();
    if (p && list) {
      const d = digits(p.phone);
      const found = list.find((x) => (d && digits(x.phone) === d) || (p.name && x.name === p.name.trim() && !x.attended));
      if (found && !found.attended) toggle(found);
    }
  };

  return (
    <>
      <div className="att-head">
        <div className="att-count">
          <span className="big">{present}</span>
          <span className="of">/ {people.length} present</span>
        </div>
        <div className="big-progress" style={{ flex: 1, minWidth: 200 }}><div style={{ width: `${people.length ? (present / people.length) * 100 : 0}%` }} /></div>
        <span className={`chip ${pending ? 'chip-warn' : 'chip-ok'}`} style={{ fontSize: '1rem', padding: '9px 16px' }}>
          {pending ? <><span className="spinner dark" style={{ width: 14, height: 14, borderWidth: 2 }} /> Saving…</> : '✓ All changes saved'}
        </span>
      </div>

      <input
        ref={inputRef}
        className="input att-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔍 Type name or mobile number…"
        autoFocus
        inputMode="search"
      />
      <div className="row" style={{ margin: '14px 0 18px', justifyContent: 'space-between' }}>
        <div className="tabs" style={{ minWidth: 460 }}>
          {[['all', `All (${people.length})`], ['absent', `Not yet (${people.length - present})`], ['present', `Present (${present})`]].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        <button className="btn btn-soft btn-lg" onClick={() => setWalkin((v) => !v)}>🚶 Walk-in (not registered)</button>
      </div>
      {walkin && <div className="card" style={{ marginBottom: 18 }}><AddPersonForm event={event} markPresent onDone={afterWalkin} /></div>}

      {people.length === 0 && <div className="card empty" style={{ padding: 50 }}>Upload the registration sheet first (Registrations tab).</div>}
      {people.length > 0 && shown.length === 0 && (
        <div className="card empty" style={{ padding: 40 }}>
          No one found for “{q}”.
          <div style={{ marginTop: 12 }}><button className="btn btn-primary" onClick={() => setWalkin(true)}>🚶 Add as walk-in</button></div>
        </div>
      )}
      <div className="att-list">
        {shown.map((a) => (
          <div key={a.id} className={`att-card ${a.attended ? 'on' : ''} ${dups.has(a.id) ? 'dup' : ''}`} onClick={() => toggle(a)}>
            <div style={{ minWidth: 0, flex: 1 }}>
              {dups.has(a.id) && <DupChip />}
              <div className="att-name">{a.name || '(no name)'}</div>
              <div className="att-phone">{fmtPhone(a.phone) || a.email || ''}</div>
              <div className="hint" style={{ minHeight: 18 }}>
                {saving[a.id] === 'saving' ? 'Saving…' : a.attended && a.attended_at ? `✓ Checked in ${new Date(a.attended_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : saving[a.id] === 'error' ? '⚠ Not saved — tap again' : ''}
              </div>
            </div>
            <button className={`switch ${a.attended ? 'on' : ''}`} aria-label="Mark present" onClick={(e) => { e.stopPropagation(); toggle(a); }}>
              <span className="knob" />
              <span className="lbl">{a.attended ? 'PRESENT' : 'MARK'}</span>
            </button>
          </div>
        ))}
      </div>
      {people.length > 0 && (
        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <button className="btn btn-green btn-xl" onClick={() => toast(pending ? 'Still saving, one moment…' : `Attendance saved ✓ — ${present} of ${people.length} present`, pending ? 'info' : 'ok')}>
            💾 Save attendance
          </button>
          <div className="hint" style={{ marginTop: 8 }}>Every tick is saved instantly — this button just confirms.</div>
        </div>
      )}
    </>
  );
}

const STAGES = [
  ['registration', '📩 Registration', 'all'],
  ['attended', '🙏 Thank-you / Brochure', 'attended'],
  ['followup1', '🔁 Follow-up 1', 'attended'],
  ['followup2', '🔁 Follow-up 2', 'attended'],
  ['followup3', '🔁 Follow-up 3', 'attended'],
];

function Mailing({ event, people, setPeople }) {
  const { toast } = useHub();
  const [stage, setStage] = useState('attended');
  const [aud, setAud] = useState('attended');
  const [picked, setPicked] = useState(new Set());
  const [drafts, setDrafts] = useState([]);
  const [draftId, setDraftId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [notes, setNotes] = useState('');
  const [lang, setLang] = useState('en');
  const [aiBusy, setAiBusy] = useState(false);
  const [files, setFiles] = useState([]); // {id,name,size}
  const [upBusy, setUpBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState({});
  const fileRef = useRef(null);

  const loadDrafts = useCallback(() => apiFetch('/api/records?kind=mail_template').then((d) => setDrafts(d.items)).catch(() => {}), []);
  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  const pickStage = (k, def) => {
    setStage(k);
    setAud(def);
    setStatus({});
  };

  const audience = useMemo(() => {
    let l = people;
    if (aud === 'attended') l = l.filter((a) => a.attended);
    if (aud === 'absent') l = l.filter((a) => !a.attended);
    if (aud === 'notsent') l = l.filter((a) => !a.mails?.[stage]);
    return l;
  }, [people, aud, stage]);

  useEffect(() => {
    setPicked(new Set(audience.filter((a) => a.email && !a.mails?.[stage]).map((a) => a.id)));
  }, [audience, stage]);

  const targets = audience.filter((a) => picked.has(a.id) && a.email);
  const allPicked = audience.length > 0 && audience.filter((a) => a.email).every((a) => picked.has(a.id));

  const chooseDraft = (id) => {
    setDraftId(id);
    const d = drafts.find((x) => x.id === id);
    if (d) {
      setSubject(d.data.subject || '');
      setBody(d.data.body || '');
    }
  };

  const aiWrite = async () => {
    setAiBusy(true);
    try {
      const d = await apiFetch('/api/events/draft', { body: { event, stage, notes, lang } });
      setSubject(d.subject);
      setBody(d.body);
      setDraftId('');
    } catch (e) {
      toast(e.message, 'error');
    }
    setAiBusy(false);
  };

  const saveDraft = async () => {
    try {
      const name = `${event.name} — ${STAGES.find((s) => s[0] === stage)[1].replace(/^\S+\s/, '')}`;
      const d = await apiFetch('/api/records', { body: { kind: 'mail_template', id: draftId || undefined, data: { name, subject, body } } });
      setDraftId(d.item.id);
      loadDrafts();
      toast('Draft saved ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast('File is larger than 3 MB — please compress it first', 'error');
    setUpBusy(true);
    try {
      const d = await apiFetch('/api/events/file', { body: { b64: await toB64(file), mime: file.type || 'application/octet-stream', name: file.name } });
      setFiles((f) => [...f, d]);
    } catch (e) {
      toast(e.message, 'error');
    }
    setUpBusy(false);
  };

  const sendAll = async () => {
    setSending(true);
    let ok = 0;
    for (const a of targets) {
      if (status[a.id] === 'sent') continue;
      setStatus((s) => ({ ...s, [a.id]: 'sending' }));
      try {
        await apiFetch('/api/events/send', {
          body: { attendeeId: a.id, to: a.email, subject: fill(subject, a, event), body: fill(body, a, event), stage, fileIds: files.map((f) => f.id) },
        });
        ok++;
        const now = new Date().toISOString();
        setStatus((s) => ({ ...s, [a.id]: 'sent' }));
        setPeople((list) => list.map((x) => (x.id === a.id ? { ...x, mails: { ...(x.mails || {}), [stage]: now } } : x)));
      } catch (e) {
        setStatus((s) => ({ ...s, [a.id]: 'error: ' + e.message }));
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    setSending(false);
    toast(`${ok} mail(s) sent ✓ — they are also in your Gmail Sent folder`, 'ok');
  };

  const sample = targets[0] || audience[0] || { name: 'Rahul Patel', email: 'rahul@example.com' };
  const noEmail = audience.filter((a) => !a.email).length;

  return (
    <>
      <div className="tabs stage-tabs" style={{ marginBottom: 20 }}>
        {STAGES.map(([k, l, def]) => {
          const sent = people.filter((a) => a.mails?.[k]).length;
          return (
            <button key={k} className={stage === k ? 'on' : ''} onClick={() => pickStage(k, def)}>
              {l}
              {sent > 0 && <span className="chip chip-ok" style={{ marginLeft: 8, padding: '2px 8px' }}>{sent} sent</span>}
            </button>
          );
        })}
      </div>

      <div className="mail-split">
        {/* recipients */}
        <div className="card">
          <div className="card-title">
            <h3>👥 Recipients</h3>
            <span className="chip" style={{ fontSize: '1rem' }}>{targets.length} selected</span>
          </div>
          <select className="select" style={{ marginBottom: 12 }} value={aud} onChange={(e) => setAud(e.target.value)}>
            <option value="all">All registered ({people.length})</option>
            <option value="attended">Attended only ({people.filter((a) => a.attended).length})</option>
            <option value="absent">Did not attend ({people.filter((a) => !a.attended).length})</option>
            <option value="notsent">Not yet sent this mail ({people.filter((a) => !a.mails?.[stage]).length})</option>
          </select>
          <label className="row" style={{ gap: 8, fontWeight: 700, cursor: 'pointer', marginBottom: 8 }}>
            <input type="checkbox" className="ck" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(audience.filter((a) => a.email).map((a) => a.id)))} />
            Select all with email
          </label>
          {noEmail > 0 && <div className="hint" style={{ marginBottom: 8 }}>{noEmail} without email (cannot be mailed)</div>}
          <div style={{ maxHeight: 520, overflowY: 'auto' }}>
            {audience.length === 0 && <div className="empty">No one in this list yet</div>}
            {audience.map((a) => {
              const sentAt = a.mails?.[stage];
              const st = status[a.id];
              return (
                <label key={a.id} className="history-item" style={{ justifyContent: 'flex-start', gap: 12, margin: '0 0 8px', opacity: a.email ? 1 : 0.5, cursor: a.email ? 'pointer' : 'default' }}>
                  <input type="checkbox" className="ck" disabled={!a.email} checked={picked.has(a.id)} onChange={() => setPicked((p) => { const n = new Set(p); n.has(a.id) ? n.delete(a.id) : n.add(a.id); return n; })} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b style={{ fontSize: '1.05rem' }}>{a.name || fmtPhone(a.phone)}</b>
                    <div className="hint" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.email || 'no email'}</div>
                  </div>
                  {st === 'sending' ? <span className="spinner dark" /> : st === 'sent' ? <span className="chip chip-ok">✓ Sent</span> : st?.startsWith('error') ? <span className="chip chip-bad" title={st}>✗</span> : sentAt ? <span className="chip chip-ok" title={fullDate(sentAt)}>✓ {new Date(sentAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span> : null}
                </label>
              );
            })}
          </div>
        </div>

        {/* composer */}
        <div className="card">
          <div className="card-title"><h3>✍️ Mail draft</h3></div>
          <div className="row" style={{ marginBottom: 14 }}>
            <select className="select grow" value={draftId} onChange={(e) => chooseDraft(e.target.value)}>
              <option value="">— Choose a saved draft —</option>
              {drafts.map((d) => <option key={d.id} value={d.id}>{d.data.name || d.data.subject}</option>)}
            </select>
          </div>
          <div className="rcard" style={{ background: 'var(--soft)', borderColor: 'transparent', marginBottom: 14 }}>
            <div className="field" style={{ marginBottom: 10 }}>
              <label>✨ AI write — anything to include? (optional)</label>
              <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. mention the brochure, 20% discount on next batch till 31 Dec" />
            </div>
            <div className="row">
              <select className="select" style={{ width: 150 }} value={lang} onChange={(e) => setLang(e.target.value)}>
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="gu">Gujarati</option>
              </select>
              <button className="btn btn-primary grow" onClick={aiWrite} disabled={aiBusy}>{aiBusy ? <span className="spinner" /> : '✨'} AI Write this mail</button>
            </div>
          </div>
          <div className="field">
            <label>Subject</label>
            <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
          </div>
          <div className="field">
            <label>Message — {'{{name}}'} = first name, {'{{event}}'} = event name</label>
            <textarea className="textarea" style={{ minHeight: 230 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Dear {{name}}, thank you for attending {{event}}…" />
          </div>
          <div className="field">
            <label>📎 Attachments (brochure, PDF, image — up to 3 MB each)</label>
            <div className="row">
              {files.map((f) => (
                <span key={f.id} className="chip" style={{ fontSize: '0.95rem', padding: '8px 12px' }}>
                  📄 {f.name} ({Math.round(f.size / 1024)} KB)
                  <button className="chip-x" style={{ background: 'none', marginLeft: 6, cursor: 'pointer', color: 'inherit' }} onClick={() => setFiles((l) => l.filter((x) => x.id !== f.id))}>✕</button>
                </span>
              ))}
              <input ref={fileRef} type="file" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
              <button className="btn btn-soft" onClick={() => fileRef.current?.click()} disabled={upBusy}>{upBusy ? <span className="spinner dark" /> : '📎'} Attach file</button>
            </div>
          </div>
          <button className="btn btn-ghost btn-block" onClick={saveDraft} disabled={!subject && !body}>💾 {draftId ? 'Update saved draft' : 'Save as draft'}</button>
        </div>

        {/* preview + send */}
        <div className="card">
          <div className="card-title"><h3>👁 Preview</h3></div>
          <div style={{ border: '2px solid var(--line)', borderRadius: 18, overflow: 'hidden', marginBottom: 16 }}>
            <div style={{ background: '#f9fafb', padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
              <div className="hint">To: {sample.name} &lt;{sample.email || 'no email'}&gt;</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', marginTop: 4 }}>{fill(subject, sample, event) || <span className="hint">(subject)</span>}</div>
            </div>
            <pre style={{ padding: 18, margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '1rem', lineHeight: 1.6, minHeight: 220, maxHeight: 380, overflowY: 'auto' }}>
              {fill(body, sample, event) || 'Write or pick a draft to see the preview.'}
            </pre>
            {files.length > 0 && <div style={{ padding: '10px 18px', borderTop: '1px solid var(--line)' }} className="hint">📎 {files.map((f) => f.name).join(', ')}</div>}
          </div>
          <button className="btn btn-green btn-xl btn-block" onClick={sendAll} disabled={sending || !targets.length || !subject || !body}>
            {sending ? <span className="spinner" /> : '✈'} Send to {targets.length} {targets.length === 1 ? 'person' : 'people'}
          </button>
          {!targets.length && <div className="hint" style={{ marginTop: 8 }}>Tick people on the left (those with an email).</div>}
        </div>
      </div>
    </>
  );
}

/* ---------------- page ---------------- */
function EventPage() {
  const { id } = useParams();
  const { toast } = useHub();
  const [event, setEvent] = useState(null);
  const [people, setPeople] = useState([]);
  const [tab, setTab] = useState('registrations');
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const d = await apiFetch('/api/events', { body: { op: 'attendees', eventId: id } });
      setPeople(d.items);
      return d.items;
    } catch (e) {
      toast(e.message, 'error');
      return null;
    }
  }, [id, toast]);

  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t) setTab(t);
    } catch {}
    (async () => {
      try {
        const ev = await apiFetch('/api/records?kind=event');
        const found = ev.items.find((x) => x.id === id);
        if (found) setEvent({ id: found.id, ...found.data });
        await reload();
      } catch (e) {
        toast(e.message, 'error');
      }
      setLoading(false);
    })();
  }, [id, reload, toast]);

  if (loading) return <div className="loading-screen"><span className="spinner dark" style={{ width: 40, height: 40 }} /></div>;
  if (!event) return <div className="card empty" style={{ padding: 60 }}>Event not found. <Link href="/events" style={{ color: 'var(--c1)', fontWeight: 800 }}>Back to events</Link></div>;

  const present = people.filter((a) => a.attended).length;
  return (
    <>
      <div className="event-hero">
        <div>
          <Link href="/events" className="hint" style={{ color: 'rgba(255,255,255,.8)', fontWeight: 700 }}>← All events</Link>
          <h1>{event.name}</h1>
          <div style={{ opacity: 0.9, fontSize: '1.1rem' }}>
            {event.date ? new Date(event.date).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' }) : 'Date not set'}
            {event.venue ? ` · ${event.venue}` : ''}
          </div>
        </div>
        <div className="row" style={{ gap: 14 }}>
          <div className="hero-stat"><b>{people.length}</b><span>Registered</span></div>
          <div className="hero-stat"><b>{present}</b><span>Present</span></div>
          <div className="hero-stat"><b>{people.filter((a) => a.mails && Object.keys(a.mails).length).length}</b><span>Mailed</span></div>
        </div>
      </div>
      <div className="tabs big-tabs" style={{ marginBottom: 22 }}>
        {[['registrations', '📋 Registrations'], ['attendance', '✅ Attendance'], ['mail', '✉️ Mail & Follow-ups']].map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'registrations' && <Registrations event={event} people={people} reload={reload} setPeople={setPeople} />}
      {tab === 'attendance' && <Attendance event={event} people={people} setPeople={setPeople} reload={reload} />}
      {tab === 'mail' && <Mailing event={event} people={people} setPeople={setPeople} />}
    </>
  );
}

export default function Page() {
  return (
    <Shell title="Event Management" icon="🎟️" color="events" showLang={false}>
      <EventPage />
    </Shell>
  );
}
