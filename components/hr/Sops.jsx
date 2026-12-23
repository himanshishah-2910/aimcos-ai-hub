'use client';
import { useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import { DeptSelect, Empty, Field, Modal, Panel, useHR, printHtml, esc, fmtDate, COLORS } from './common';

function NewSop({ onClose, onDone }) {
  const { roles, deptName, roleById, save, settings } = useHR();
  const { toast } = useHub();
  const [f, setF] = useState({ dept_id: '', role_id: '', title: '', context: '' });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!f.dept_id || !f.title.trim()) return toast('Department and SOP title are required', 'error');
    setBusy(true);
    try {
      const d = await apiFetch('/api/hr/ai', { body: { op: 'sop', dept: deptName(f.dept_id), role: roleById[f.role_id]?.data.title, title: f.title, context: f.context, company: settings.company } });
      const item = await save('hr_sop', { ...d, title: d.title || f.title, dept_id: f.dept_id, role_id: f.role_id, context: f.context, version: 1, status: 'Draft', updated: new Date().toISOString(), history: [] });
      toast('SOP ready ✓', 'ok');
      onDone(item);
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  return (
    <Modal
      title="✨ New SOP with AI"
      onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={go} disabled={busy}>{busy ? <><span className="spinner" /> Writing SOP…</> : '✨ Create SOP'}</button></>}
    >
      <div className="hr-form">
        <Field label="Department *"><DeptSelect value={f.dept_id} onChange={(v) => setF({ ...f, dept_id: v, role_id: '' })} allowAll={false} /></Field>
        <Field label="Job role (optional)" span={2}>
          <select className="select" value={f.role_id} onChange={(e) => setF({ ...f, role_id: e.target.value })}>
            <option value="">Whole department</option>
            {roles.filter((r) => r.data.dept_id === f.dept_id).map((r) => <option key={r.id} value={r.id}>{r.data.title}</option>)}
          </select>
        </Field>
        <Field label="SOP title / process *" span={3}><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Inquiry to order — handling a new sales inquiry" /></Field>
        <Field label="How your company does it (optional, AI follows this)" span={3} hint="e.g. Inquiry comes on IndiaMART/phone → enter in CRM within 1 hour → call in 2 hours → quotation in 24 hours → follow-up on day 2, 5, 10">
          <textarea className="textarea" style={{ minHeight: 110 }} value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function sopHtml(s, H) {
  const d = s.data;
  return `<h1>SOP: ${esc(d.title)}</h1><div class="sub">${esc(H.settings.company)} · ${esc(H.deptName(d.dept_id))}${d.role_id ? ' · ' + esc(H.roleById[d.role_id]?.data.title || '') : ''} · Version ${d.version || 1} · ${esc(d.status || 'Draft')} · ${esc(fmtDate(d.updated))}</div><div class="bar"></div>
  <h2>Purpose</h2><p>${esc(d.purpose)}</p><h2>Scope</h2><p>${esc(d.scope)}</p>
  <h2>Responsibilities</h2><table><tbody>${(d.responsibilities || []).map((r) => `<tr><th>${esc(r.role)}</th><td>${esc(r.duty)}</td></tr>`).join('')}</tbody></table>
  <h2>Procedure</h2>${(d.steps || []).map((st, i) => `<p><b>${i + 1}. ${esc(st.heading)}</b> <span class="sub">— ${esc(st.owner || '')} ${st.timeline ? '· ' + esc(st.timeline) : ''}</span></p><ol>${(st.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`).join('')}
  <h2>Records to keep</h2><ul>${(d.records || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  <h2>How we check it is followed</h2><ul>${(d.kpis || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  <h2>Escalation</h2><p>${esc(d.escalation || '')}</p>`;
}

function EditSop({ sop, onClose }) {
  const { save } = useHR();
  const { toast } = useHub();
  const d = sop.data;
  const [f, setF] = useState({
    title: d.title,
    purpose: d.purpose || '',
    scope: d.scope || '',
    steps: (d.steps || []).map((s) => `## ${s.heading} | ${s.owner || ''} | ${s.timeline || ''}\n${(s.items || []).map((x) => `- ${x}`).join('\n')}`).join('\n\n'),
    records: (d.records || []).join('\n'),
    kpis: (d.kpis || []).join('\n'),
    escalation: d.escalation || '',
  });
  const submit = async () => {
    const steps = f.steps
      .split(/\n(?=## )/)
      .map((blk) => {
        const [head, ...rest] = blk.trim().split('\n');
        const [heading, owner, timeline] = head.replace(/^##\s*/, '').split('|').map((x) => (x || '').trim());
        return { heading, owner, timeline, items: rest.map((x) => x.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean) };
      })
      .filter((s) => s.heading);
    await save('hr_sop', { ...d, title: f.title, purpose: f.purpose, scope: f.scope, steps, records: f.records.split('\n').filter(Boolean), kpis: f.kpis.split('\n').filter(Boolean), escalation: f.escalation, version: (d.version || 1) + 1, updated: new Date().toISOString(), history: [...(d.history || []), { version: d.version || 1, date: d.updated, steps: d.steps }].slice(-10) }, sop.id);
    toast('SOP saved as a new version ✓', 'ok');
    onClose();
  };
  return (
    <Modal title="✏️ Edit SOP" onClose={onClose} wide footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit}>💾 Save new version</button></>}>
      <div className="hr-form">
        <Field label="Title" span={3}><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Purpose" span={3}><textarea className="textarea" style={{ minHeight: 60 }} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></Field>
        <Field label="Scope" span={3}><textarea className="textarea" style={{ minHeight: 60 }} value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} /></Field>
        <Field label="Procedure — each stage starts with “## Stage | Owner | Timeline”, then “- step” lines" span={3}>
          <textarea className="textarea" style={{ minHeight: 280, fontFamily: 'ui-monospace, monospace', fontSize: '.92rem' }} value={f.steps} onChange={(e) => setF({ ...f, steps: e.target.value })} />
        </Field>
        <Field label="Records to keep (one per line)"><textarea className="textarea" value={f.records} onChange={(e) => setF({ ...f, records: e.target.value })} /></Field>
        <Field label="How we check (one per line)"><textarea className="textarea" value={f.kpis} onChange={(e) => setF({ ...f, kpis: e.target.value })} /></Field>
        <Field label="Escalation"><textarea className="textarea" value={f.escalation} onChange={(e) => setF({ ...f, escalation: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function Sops() {
  const H = useHR();
  const { raw, depts, deptName, roleById, save, remove, settings } = H;
  const { toast } = useHub();
  const sops = raw.hr_sop || [];
  const [sel, setSel] = useState(sops[0]?.id || '');
  const [newOpen, setNewOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [ctx, setCtx] = useState('');
  const [busy, setBusy] = useState(false);
  const sop = sops.find((s) => s.id === sel);
  const d = sop?.data;

  const revise = async () => {
    if (!ctx.trim()) return toast('Write what to change', 'error');
    setBusy(true);
    try {
      const r = await apiFetch('/api/hr/ai', { body: { op: 'sop', dept: deptName(d.dept_id), role: roleById[d.role_id]?.data.title, title: d.title, context: [d.context, ctx].filter(Boolean).join('\n'), current: { purpose: d.purpose, scope: d.scope, responsibilities: d.responsibilities, steps: d.steps, records: d.records, kpis: d.kpis, escalation: d.escalation }, company: settings.company } });
      await save('hr_sop', { ...d, ...r, title: d.title, context: [d.context, ctx].filter(Boolean).join('\n'), version: (d.version || 1) + 1, status: 'Draft', updated: new Date().toISOString(), history: [...(d.history || []), { version: d.version || 1, date: d.updated, steps: d.steps }].slice(-10) }, sop.id);
      setCtx('');
      toast('SOP revised — new version ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  return (
    <div className="hr-split">
      <Panel title="📘 SOPs" right={<button className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>✨ New SOP</button>} className="hr-side">
        {depts.map((dp) => {
          const ss = sops.filter((s) => s.data.dept_id === dp.id);
          return (
            <div key={dp.id} className="hr-side-group">
              <div className="hr-side-h" style={{ color: dp.data.color }}>{dp.data.name} <span className="hint">({ss.length})</span></div>
              {ss.map((s) => (
                <button key={s.id} className={`hr-side-item ${sel === s.id ? 'on' : ''}`} onClick={() => setSel(s.id)}>
                  <b>{s.data.title}</b>
                  <small>v{s.data.version || 1} · {s.data.status || 'Draft'}{s.data.role_id ? ` · ${roleById[s.data.role_id]?.data.title || ''}` : ''}</small>
                </button>
              ))}
            </div>
          );
        })}
      </Panel>
      <div className="hr-stack" style={{ minWidth: 0 }}>
        {!sop ? (
          <Panel><Empty icon="📘" text="Create an SOP — describe how your team works and AI writes a clean SOP."><button className="btn btn-primary" onClick={() => setNewOpen(true)}>✨ New SOP</button></Empty></Panel>
        ) : (
          <>
            <div className="card hr-role-head">
              <div style={{ minWidth: 0 }}>
                <div className="hint">{deptName(d.dept_id)}{d.role_id ? ` · ${roleById[d.role_id]?.data.title}` : ''} · Version {d.version || 1} · updated {fmtDate(d.updated)}</div>
                <h2>{d.title}</h2>
                <p>{d.purpose}</p>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <select className="select" value={d.status || 'Draft'} onChange={(e) => save('hr_sop', { ...d, status: e.target.value }, sop.id)} style={{ width: 150 }}><option>Draft</option><option>Approved</option><option>Under review</option></select>
                <button className="btn btn-soft btn-sm" onClick={() => setEdit(true)}>✏️ Edit</button>
                <button className="btn btn-soft btn-sm" onClick={() => printHtml(`SOP ${d.title}`, sopHtml(sop, H))}>🖨 PDF</button>
                <button className="btn btn-ghost btn-sm" onClick={async () => { if (confirm('Delete this SOP?')) { await remove('hr_sop', sop.id); setSel(''); } }}>🗑</button>
              </div>
            </div>

            <Panel title="🔁 Procedure flow">
              <div className="hr-flow">
                {(d.steps || []).map((st, i) => (
                  <div key={i} className="hr-flow-step" style={{ '--fc': COLORS[i % COLORS.length] }}>
                    <div className="hr-flow-n">{i + 1}</div>
                    <div className="hr-flow-body">
                      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                        <b>{st.heading}</b>
                        <div className="row" style={{ gap: 6 }}>{st.owner && <span className="chip">👤 {st.owner}</span>}{st.timeline && <span className="chip chip-warn">⏱ {st.timeline}</span>}</div>
                      </div>
                      <ul>{(st.items || []).map((x, j) => <li key={j}>{x}</li>)}</ul>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
            <div className="hr-grid-3">
              <Panel title="👥 Responsibilities">{(d.responsibilities || []).map((r, i) => <div key={i} className="hr-resp"><b>{r.role}</b><span>{r.duty}</span></div>)}</Panel>
              <Panel title="🗂 Records to keep"><ul className="hr-ul">{(d.records || []).map((x, i) => <li key={i}>{x}</li>)}</ul></Panel>
              <Panel title="📏 How we check"><ul className="hr-ul">{(d.kpis || []).map((x, i) => <li key={i}>{x}</li>)}</ul>{d.escalation && <p className="hr-quote">⚠ <b>Escalation:</b> {d.escalation}</p>}</Panel>
            </div>
            <Panel title="✨ Improve with AI">
              <div className="row">
                <input className="input grow" value={ctx} onChange={(e) => setCtx(e.target.value)} placeholder="e.g. Add a step to update the CRM after every call; follow-up on day 2, 5 and 10" />
                <button className="btn btn-primary" onClick={revise} disabled={busy}>{busy ? <span className="spinner" /> : '✨'} Revise SOP</button>
              </div>
              {d.scope && <p className="hint" style={{ marginBottom: 0 }}><b>Scope:</b> {d.scope}</p>}
            </Panel>
          </>
        )}
      </div>
      {newOpen && <NewSop onClose={() => setNewOpen(false)} onDone={(s) => setSel(s.id)} />}
      {edit && sop && <EditSop sop={sop} onClose={() => setEdit(false)} />}
    </div>
  );
}
