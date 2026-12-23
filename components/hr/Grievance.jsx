'use client';
import { useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import { dateKey } from '@/lib/hrcalc';
import { EmpSelect, Empty, Field, HRChart, Modal, Panel, Stat, useHR, downloadExcel, fmtDate } from './common';

const CATS = ['Salary & payments', 'Leave & attendance', 'Workplace behaviour', 'Harassment', 'Manager / team', 'Work environment & safety', 'Facilities', 'Policy', 'Other'];
const STATUSES = ['Open', 'In progress', 'On hold', 'Resolved', 'Closed'];
const SC = { Open: 'chip-bad', 'In progress': 'chip-warn', 'On hold': '', Resolved: 'chip-ok', Closed: 'chip-ok' };

function Submit() {
  const { empById, deptName } = useHR();
  const { toast } = useHub();
  const [f, setF] = useState({ emp_id: '', category: '', subject: '', statement: '', priority: 'Medium' });
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [chk, setChk] = useState('');
  const [chkRes, setChkRes] = useState(null);
  const send = async () => {
    if (!f.emp_id || !f.category) return toast('Select your name and the field of the problem', 'error');
    setBusy(true);
    try {
      const e = empById[f.emp_id];
      const d = await apiFetch('/api/hr/grievance', { body: { op: 'submit', ...f, emp_name: e?.data.name, dept: deptName(e?.data.dept_id) } });
      setTicket(d.ticket);
      setF({ emp_id: '', category: '', subject: '', statement: '', priority: 'Medium' });
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  const check = async () => {
    try {
      setChkRes(await apiFetch('/api/hr/grievance', { body: { op: 'status', ticket: chk } }));
    } catch (e) {
      setChkRes({ error: e.message });
    }
  };
  return (
    <div className="hr-grid-2 wide-left">
      <Panel title="📝 Share your problem with HR">
        {ticket ? (
          <div className="hr-ticket">
            <div>✅</div>
            <h2>Your grievance is registered</h2>
            <p>Your ticket number</p>
            <b>{ticket}</b>
            <p className="hint">Keep this number to check the status. Only HR can read your complaint.</p>
            <button className="btn btn-primary" onClick={() => setTicket('')}>Raise another</button>
          </div>
        ) : (
          <div className="hr-form">
            <Field label="Your name *" span={3}><EmpSelect value={f.emp_id} onChange={(v) => setF({ ...f, emp_id: v })} placeholder="Select your name" /></Field>
            <Field label="Field of the problem *" span={2}>
              <select className="select" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                <option value="">Select…</option>
                {CATS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="How urgent?"><select className="select" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option>Low</option><option>Medium</option><option>High</option><option>Urgent</option></select></Field>
            <Field label="Subject (one line)" span={3}><input className="input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
            <Field label="Problem statement *" span={3} hint="Write what happened, when, and who was involved. Only HR can see this.">
              <textarea className="textarea" style={{ minHeight: 150 }} value={f.statement} onChange={(e) => setF({ ...f, statement: e.target.value })} />
            </Field>
            <div style={{ gridColumn: 'span 3' }}><button className="btn btn-primary btn-lg" onClick={send} disabled={busy}>{busy ? <span className="spinner" /> : '📨'} Submit grievance</button></div>
          </div>
        )}
      </Panel>
      <Panel title="🔎 Check my ticket">
        <div className="row">
          <input className="input grow" value={chk} onChange={(e) => setChk(e.target.value.toUpperCase())} placeholder="GRV-0001" />
          <button className="btn btn-soft" onClick={check}>Check</button>
        </div>
        {chkRes && (chkRes.error ? <p className="txt-bad">{chkRes.error}</p> : (
          <div className="hr-chk">
            <b>{chkRes.ticket}</b>
            <span className={`chip ${SC[chkRes.status]}`} style={{ fontSize: '1rem' }}>{chkRes.status}</span>
            <div className="hint">Raised {fmtDate(chkRes.date)}{chkRes.resolved_on ? ` · resolved ${fmtDate(chkRes.resolved_on)}` : ''}</div>
          </div>
        ))}
        <p className="hint" style={{ marginTop: 16 }}>🔒 Privacy: complaints are visible only to HR after entering the HR password.</p>
      </Panel>
    </div>
  );
}

function TicketModal({ t, pass, onClose, onSaved }) {
  const { toast } = useHub();
  const [f, setF] = useState({ status: t.data.status, priority: t.data.priority, note: '', date: dateKey(), resolution: t.data.resolution || '', assigned_to: t.data.assigned_to || '' });
  const [busy, setBusy] = useState(false);
  const d = t.data;
  const days = Math.max(0, Math.round(((d.resolved_on ? new Date(d.resolved_on) : new Date()) - new Date(d.date)) / 86400000));
  const saveUpd = async () => {
    if (!f.note.trim() && f.status === d.status && f.priority === d.priority && f.resolution === (d.resolution || '')) return toast('Write a step / note or change the status', 'error');
    setBusy(true);
    try {
      const r = await apiFetch('/api/hr/grievance', { body: { op: 'update', pass, id: t.id, ...f } });
      onSaved(r.item);
      setF({ ...f, note: '' });
      toast('Ticket updated ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  return (
    <Modal title={`${d.ticket} — ${d.subject || d.category}`} onClose={onClose} wide>
      <div className="hr-grid-2 wide-left">
        <div>
          <div className="row" style={{ gap: 6, marginBottom: 10 }}>
            <span className={`chip ${SC[d.status]}`}>{d.status}</span>
            <span className="chip">{d.category}</span>
            <span className={`chip ${d.priority === 'Urgent' || d.priority === 'High' ? 'chip-bad' : ''}`}>{d.priority}</span>
            <span className="chip">{days} day{days === 1 ? '' : 's'} {d.resolved_on ? 'to resolve' : 'open'}</span>
          </div>
          <div className="hr-kv two">
            <div><small>Employee</small><b>{d.emp_name}</b></div>
            <div><small>Department</small><b>{d.dept || '—'}</b></div>
            <div><small>Raised on</small><b>{fmtDate(d.date)}</b></div>
            <div><small>Resolved on</small><b>{fmtDate(d.resolved_on)}</b></div>
          </div>
          <h3>Problem statement</h3>
          <p className="hr-quote">{d.statement}</p>
          {d.resolution && <><h3>Resolution</h3><p className="hr-quote ok">{d.resolution}</p></>}
          <h3>Timeline / steps taken</h3>
          <div className="hr-timeline">
            {(d.updates || []).map((u, i) => (
              <div key={i}>
                <span className={`chip ${SC[u.status]}`}>{u.status}</span>
                <b>{fmtDate(u.date)}</b>
                <p>{u.note || '—'}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="hr-upd">
          <h3>Update ticket</h3>
          <Field label="Status"><select className="select" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Priority"><select className="select" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option>Low</option><option>Medium</option><option>High</option><option>Urgent</option></select></Field>
          <Field label="Date of this step"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Assigned to"><input className="input" value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })} placeholder="e.g. HR Manager" /></Field>
          <Field label="Step taken / note"><textarea className="textarea" style={{ minHeight: 90 }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Spoke with the employee and the supervisor separately" /></Field>
          <Field label="Final resolution (when resolving)"><textarea className="textarea" style={{ minHeight: 70 }} value={f.resolution} onChange={(e) => setF({ ...f, resolution: e.target.value })} /></Field>
          <button className="btn btn-primary btn-block" onClick={saveUpd} disabled={busy}>{busy ? <span className="spinner" /> : '💾'} Save update</button>
        </div>
      </div>
    </Modal>
  );
}

function HRDesk() {
  const { toast } = useHub();
  const [pass, setPass] = useState('');
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const [fs, setFs] = useState('');
  const [fc, setFc] = useState('');
  const [chg, setChg] = useState(false);
  const unlock = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const d = await apiFetch('/api/hr/grievance', { body: { op: 'list', pass } });
      setItems(d.items);
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(false);
  };
  if (!items)
    return (
      <Panel>
        <form className="hr-lock" onSubmit={unlock}>
          <div className="hr-lock-ic">🔒</div>
          <h2>HR grievance desk</h2>
          <p className="hint">Complaints are private. Enter the HR password to open the list.</p>
          <input className="input" type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="HR password" style={{ maxWidth: 280, textAlign: 'center', fontSize: '1.2rem' }} />
          <button className="btn btn-primary btn-lg" disabled={busy || !pass}>{busy ? <span className="spinner" /> : '🔓'} Open</button>
        </form>
      </Panel>
    );
  const list = [...items].sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
  const shown = list.filter((t) => (!fs || t.data.status === fs) && (!fc || t.data.category === fc));
  const resolved = list.filter((t) => t.data.resolved_on);
  const avgDays = resolved.length ? (resolved.reduce((a, t) => a + (new Date(t.data.resolved_on) - new Date(t.data.date)) / 86400000, 0) / resolved.length).toFixed(1) : '—';
  const byCat = CATS.map((c) => list.filter((t) => t.data.category === c).length);
  const byStatus = STATUSES.map((s) => list.filter((t) => t.data.status === s).length);
  const exportX = () => downloadExcel('Grievances', [{ name: 'Grievances', rows: list.map((t) => ({ Ticket: t.data.ticket, Date: fmtDate(t.data.date), Employee: t.data.emp_name, Department: t.data.dept, Category: t.data.category, Priority: t.data.priority, Subject: t.data.subject, Status: t.data.status, 'Resolved on': fmtDate(t.data.resolved_on), Steps: (t.data.updates || []).length, Resolution: t.data.resolution || '' })) }]);
  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="🎫" label="Total tickets" value={list.length} />
        <Stat icon="🔴" label="Open / in progress" value={list.filter((t) => !['Resolved', 'Closed'].includes(t.data.status)).length} color="#dc2626" />
        <Stat icon="✅" label="Resolved" value={resolved.length} color="#16a34a" />
        <Stat icon="⏱" label="Avg. days to resolve" value={avgDays} color="#7c3aed" />
      </div>
      <div className="hr-grid-2">
        <Panel title="📂 By field of problem"><HRChart type="bar" horizontal labels={CATS} datasets={[{ label: 'Tickets', data: byCat, color: '#7c3aed' }]} height={240} legend={false} /></Panel>
        <Panel title="🚦 By status"><HRChart type="doughnut" labels={STATUSES} datasets={[{ label: 'Tickets', data: byStatus, colors: ['#dc2626', '#d97706', '#94a3b8', '#16a34a', '#0f766e'] }]} height={240} /></Panel>
      </div>
      <Panel
        title="🎫 Grievance tickets"
        right={
          <>
            <select className="select" value={fs} onChange={(e) => setFs(e.target.value)} style={{ maxWidth: 160 }}><option value="">All status</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            <select className="select" value={fc} onChange={(e) => setFc(e.target.value)} style={{ maxWidth: 220 }}><option value="">All fields</option>{CATS.map((s) => <option key={s}>{s}</option>)}</select>
            <button className="btn btn-soft btn-sm" onClick={exportX}>⬇ Excel</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setChg(true)}>🔑 Change password</button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setItems(null); setPass(''); }}>🔒 Lock</button>
          </>
        }
      >
        {shown.length === 0 ? (
          <Empty icon="🎫" text="No tickets." />
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Ticket</th><th>Raised</th><th>Employee</th><th>Field</th><th>Subject</th><th>Priority</th><th>Status</th><th>Resolved</th></tr></thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.id} onClick={() => setOpen(t)} style={{ cursor: 'pointer' }}>
                    <td><b>{t.data.ticket}</b></td>
                    <td>{fmtDate(t.data.date)}</td>
                    <td>{t.data.emp_name}<div className="hint">{t.data.dept}</div></td>
                    <td>{t.data.category}</td>
                    <td style={{ maxWidth: 280 }}>{t.data.subject || t.data.statement.slice(0, 60) + '…'}</td>
                    <td><span className={`chip ${t.data.priority === 'Urgent' || t.data.priority === 'High' ? 'chip-bad' : ''}`}>{t.data.priority}</span></td>
                    <td><span className={`chip ${SC[t.data.status]}`}>{t.data.status}</span></td>
                    <td>{fmtDate(t.data.resolved_on)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {open && <TicketModal t={open} pass={pass} onClose={() => setOpen(null)} onSaved={(it) => { setItems(items.map((x) => (x.id === it.id ? it : x))); setOpen(it); }} />}
      {chg && <ChangePass pass={pass} onClose={() => setChg(false)} onDone={(p) => setPass(p)} />}
    </div>
  );
}

function ChangePass({ pass, onClose, onDone }) {
  const { toast } = useHub();
  const [np, setNp] = useState('');
  return (
    <Modal title="🔑 Change HR grievance password" onClose={onClose} footer={<button className="btn btn-primary" onClick={async () => { try { await apiFetch('/api/hr/grievance', { body: { op: 'set_pass', pass, new_pass: np } }); onDone(np); toast('Password changed ✓', 'ok'); onClose(); } catch (e) { toast(e.message, 'error'); } }}>Save</button>}>
      <Field label="New password (min 4 characters)"><input className="input" type="password" value={np} onChange={(e) => setNp(e.target.value)} /></Field>
    </Modal>
  );
}

export default function Grievance() {
  const [view, setView] = useState('submit');
  return (
    <div className="hr-stack">
      <div className="hr-subtabs inline">
        {[['submit', '📝 Raise a grievance (employees)'], ['desk', '🔒 HR desk (password)']].map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
      </div>
      {view === 'submit' ? <Submit /> : <HRDesk />}
    </div>
  );
}
