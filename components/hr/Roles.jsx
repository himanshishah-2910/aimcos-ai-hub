'use client';
import { useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import { DeptSelect, Empty, Field, HRChart, Modal, Panel, useHR, downloadExcel, printHtml, esc, COLORS } from './common';

function RoleModal({ role, onClose, onSaved }) {
  const { save, deptName, settings } = useHR();
  const { toast } = useHub();
  const [f, setF] = useState(role ? { ...role.data } : { dept_id: '', title: '', jd: '', context: '', kras: [], competencies: [], summary: '' });
  const [busy, setBusy] = useState('');
  const writeJD = async () => {
    if (!f.title) return toast('Type the job title first', 'error');
    setBusy('jd');
    try {
      const d = await apiFetch('/api/hr/ai', { body: { op: 'jd', title: f.title, dept: deptName(f.dept_id), company: settings.company } });
      setF((x) => ({ ...x, jd: d.jd }));
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy('');
  };
  const submit = async (gen) => {
    if (!f.title.trim() || !f.dept_id) return toast('Department and job title are required', 'error');
    setBusy(gen ? 'gen' : 'save');
    try {
      let data = { ...f, title: f.title.trim() };
      if (gen) {
        const d = await apiFetch('/api/hr/ai', { body: { op: 'kra', title: data.title, jd: data.jd, dept: deptName(data.dept_id), context: data.context, company: settings.company } });
        data = { ...data, kras: d.kras, competencies: d.competencies || [], summary: d.summary || '', generated_at: new Date().toISOString() };
      }
      const item = await save('hr_role', data, role?.id);
      toast(gen ? 'KRA & KPI ready ✓' : 'Saved ✓', 'ok');
      onSaved?.(item);
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy('');
  };
  return (
    <Modal
      title={role ? `Edit job role — ${role.data.title}` : 'New job role'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-soft" onClick={() => submit(false)} disabled={!!busy}>💾 Save only</button>
          <button className="btn btn-primary" onClick={() => submit(true)} disabled={!!busy}>{busy === 'gen' ? <span className="spinner" /> : '✨'} {role?.data.kras?.length ? 'Save & regenerate KRA/KPI' : 'Save & create KRA/KPI with AI'}</button>
        </>
      }
    >
      <div className="hr-form">
        <Field label="Department *"><DeptSelect value={f.dept_id} onChange={(v) => setF({ ...f, dept_id: v })} allowAll={false} /></Field>
        <Field label="Job title *" span={2}><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Sales Executive" /></Field>
        <Field label={<>Job description (JD) <button className="btn btn-soft btn-sm" style={{ marginLeft: 8 }} onClick={writeJD} disabled={!!busy}>{busy === 'jd' ? <span className="spinner dark" /> : '✨'} Write JD with AI</button></>} span={3}>
          <textarea className="textarea" style={{ minHeight: 140 }} value={f.jd} onChange={(e) => setF({ ...f, jd: e.target.value })} placeholder="Paste the JD, or let AI write it from the title" />
        </Field>
        <Field label="Context for AI (optional)" span={3} hint="e.g. Field sales in Gujarat, B2B industrial buyers, CRM is Zoho, monthly target ₹10 lakh">
          <textarea className="textarea" style={{ minHeight: 80 }} value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export default function Roles() {
  const H = useHR();
  const { depts, roles, active, save, remove, deptName, settings } = H;
  const { toast } = useHub();
  const [sel, setSel] = useState(roles[0]?.id || '');
  const [edit, setEdit] = useState(null);
  const [ctx, setCtx] = useState('');
  const [busy, setBusy] = useState(false);
  const [editKra, setEditKra] = useState(false);
  const role = roles.find((r) => r.id === sel);
  const [draft, setDraft] = useState(null);

  const regen = async () => {
    setBusy(true);
    try {
      const d = await apiFetch('/api/hr/ai', { body: { op: 'kra', title: role.data.title, jd: role.data.jd, dept: deptName(role.data.dept_id), context: [role.data.context, ctx].filter(Boolean).join('\n'), current: ctx ? role.data.kras : undefined, company: settings.company } });
      await save('hr_role', { ...role.data, kras: d.kras, competencies: d.competencies || role.data.competencies, summary: d.summary || role.data.summary, context: [role.data.context, ctx].filter(Boolean).join('\n'), generated_at: new Date().toISOString() }, role.id);
      setCtx('');
      toast('KRA & KPI updated ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  const startEdit = () => {
    setDraft(JSON.parse(JSON.stringify(role.data.kras || [])));
    setEditKra(true);
  };
  const saveKra = async () => {
    const total = draft.reduce((a, k) => a + (Number(k.weight) || 0), 0);
    if (total !== 100) return toast(`Weightages add up to ${total}% — they must total 100%`, 'error');
    await save('hr_role', { ...role.data, kras: draft }, role.id);
    setEditKra(false);
    toast('Saved ✓', 'ok');
  };
  const exportRole = (kind) => {
    const rows = (role.data.kras || []).flatMap((k) => (k.kpis || []).map((p) => ({ KRA: k.area, 'Weight %': k.weight, KPI: p.kpi, Target: p.target, Measure: p.measure, Frequency: p.frequency })));
    if (kind === 'xlsx') return downloadExcel(`KRA KPI ${role.data.title}`, [{ name: 'KRA KPI', rows }]);
    printHtml(
      `KRA KPI ${role.data.title}`,
      `<h1>${esc(role.data.title)} — KRA & KPI</h1><div class="sub">${esc(settings.company)} · ${esc(deptName(role.data.dept_id))}</div><div class="bar"></div>
      ${role.data.summary ? `<p><b>Role purpose:</b> ${esc(role.data.summary)}</p>` : ''}
      ${role.data.jd ? `<h2>Job description</h2><p style="white-space:pre-wrap">${esc(role.data.jd)}</p>` : ''}
      ${(role.data.kras || []).map((k) => `<h2>${esc(k.area)} — ${k.weight}%</h2><p class="sub">${esc(k.description || '')}</p><table><thead><tr><th>KPI</th><th>Target</th><th>How measured</th><th>Frequency</th></tr></thead><tbody>${(k.kpis || []).map((p) => `<tr><td>${esc(p.kpi)}</td><td>${esc(p.target)}</td><td>${esc(p.measure)}</td><td>${esc(p.frequency)}</td></tr>`).join('')}</tbody></table>`).join('')}
      ${role.data.competencies?.length ? `<h2>Key competencies</h2><p>${role.data.competencies.map(esc).join(' · ')}</p>` : ''}`
    );
  };

  return (
    <div className="hr-split">
      <Panel title="💼 Job roles" right={<button className="btn btn-primary btn-sm" onClick={() => setEdit({})}>➕ Job role</button>} className="hr-side">
        {depts.map((d) => {
          const rs = roles.filter((r) => r.data.dept_id === d.id);
          return (
            <div key={d.id} className="hr-side-group">
              <div className="hr-side-h" style={{ color: d.data.color }}>{d.data.name} <span className="hint">({rs.length})</span></div>
              {rs.length === 0 && <div className="hint" style={{ padding: '4px 10px' }}>No roles yet</div>}
              {rs.map((r) => (
                <button key={r.id} className={`hr-side-item ${sel === r.id ? 'on' : ''}`} onClick={() => { setSel(r.id); setEditKra(false); }}>
                  <b>{r.data.title}</b>
                  <small>{(r.data.kras || []).length} KRAs · {active.filter((e) => e.data.role_id === r.id).length} people</small>
                </button>
              ))}
            </div>
          );
        })}
      </Panel>

      <div className="hr-stack" style={{ minWidth: 0 }}>
        {!role ? (
          <Panel><Empty icon="🎯" text="Add a job role — AI writes its KRAs and KPIs.">
            <button className="btn btn-primary" onClick={() => setEdit({})}>➕ Add job role</button>
          </Empty></Panel>
        ) : (
          <>
            <div className="card hr-role-head">
              <div style={{ minWidth: 0 }}>
                <div className="hint">{deptName(role.data.dept_id)}</div>
                <h2>{role.data.title}</h2>
                {role.data.summary && <p>{role.data.summary}</p>}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-soft btn-sm" onClick={() => setEdit(role)}>✏️ Edit role / JD</button>
                <button className="btn btn-soft btn-sm" onClick={() => exportRole('xlsx')}>⬇ Excel</button>
                <button className="btn btn-soft btn-sm" onClick={() => exportRole('pdf')}>🖨 PDF</button>
                <button className="btn btn-ghost btn-sm" onClick={async () => { if (confirm('Delete this job role?')) { await remove('hr_role', role.id); setSel(''); } }}>🗑</button>
              </div>
            </div>

            {(role.data.kras || []).length === 0 ? (
              <Panel><Empty icon="✨" text="No KRAs yet."><button className="btn btn-primary" onClick={regen} disabled={busy}>{busy ? <span className="spinner" /> : '✨'} Create KRA & KPI with AI</button></Empty></Panel>
            ) : editKra ? (
              <Panel title="✏️ Edit KRAs & KPIs" right={<><button className="btn btn-ghost btn-sm" onClick={() => setEditKra(false)}>Cancel</button><button className="btn btn-primary btn-sm" onClick={saveKra}>💾 Save</button></>}>
                <span className={`chip ${draft.reduce((a, k) => a + (Number(k.weight) || 0), 0) === 100 ? 'chip-ok' : 'chip-bad'}`}>Total weight {draft.reduce((a, k) => a + (Number(k.weight) || 0), 0)}%</span>
                {draft.map((k, i) => (
                  <div key={i} className="hr-kra-edit">
                    <div className="row">
                      <input className="input grow" value={k.area} onChange={(e) => { const d = [...draft]; d[i] = { ...k, area: e.target.value }; setDraft(d); }} />
                      <input className="input" type="number" style={{ width: 100 }} value={k.weight} onChange={(e) => { const d = [...draft]; d[i] = { ...k, weight: Number(e.target.value) || 0 }; setDraft(d); }} />
                      <span>%</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => setDraft(draft.filter((_, j) => j !== i))}>🗑</button>
                    </div>
                    {(k.kpis || []).map((p, j) => (
                      <div key={j} className="hr-kpi-edit">
                        {['kpi', 'target', 'measure', 'frequency'].map((fld) => (
                          <input key={fld} className="input" placeholder={fld} value={p[fld] || ''} onChange={(e) => { const d = [...draft]; const kp = [...k.kpis]; kp[j] = { ...p, [fld]: e.target.value }; d[i] = { ...k, kpis: kp }; setDraft(d); }} />
                        ))}
                        <button className="btn btn-ghost btn-sm" onClick={() => { const d = [...draft]; d[i] = { ...k, kpis: k.kpis.filter((_, x) => x !== j) }; setDraft(d); }}>✕</button>
                      </div>
                    ))}
                    <button className="btn btn-soft btn-sm" onClick={() => { const d = [...draft]; d[i] = { ...k, kpis: [...(k.kpis || []), { kpi: '', target: '', measure: '', frequency: 'Monthly' }] }; setDraft(d); }}>➕ KPI</button>
                  </div>
                ))}
                <button className="btn btn-soft" onClick={() => setDraft([...draft, { area: 'New KRA', weight: 0, kpis: [] }])}>➕ KRA</button>
              </Panel>
            ) : (
              <>
                <div className="hr-grid-2 wide-left">
                  <div className="hr-kras">
                    {(role.data.kras || []).map((k, i) => (
                      <div key={i} className="hr-kra" style={{ '--kc': COLORS[i % COLORS.length] }}>
                        <div className="hr-kra-top">
                          <b>{k.area}</b>
                          <span className="hr-kra-w">{k.weight}%</span>
                        </div>
                        <div className="hr-kra-bar"><div style={{ width: `${k.weight}%` }} /></div>
                        {k.description && <p className="hint">{k.description}</p>}
                        <table className="hr-table compact">
                          <thead><tr><th>KPI</th><th>Target</th><th>How measured</th><th>When</th></tr></thead>
                          <tbody>{(k.kpis || []).map((p, j) => <tr key={j}><td><b>{p.kpi}</b></td><td>{p.target}</td><td className="hint">{p.measure}</td><td>{p.frequency}</td></tr>)}</tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                  <div className="hr-stack">
                    <Panel title="⚖ Weightage">
                      <HRChart type="doughnut" labels={(role.data.kras || []).map((k) => k.area)} datasets={[{ label: 'Weight %', data: (role.data.kras || []).map((k) => k.weight) }]} height={230} legend={false} />
                    </Panel>
                    {role.data.competencies?.length > 0 && (
                      <Panel title="🧠 Key competencies"><div className="row" style={{ gap: 6 }}>{role.data.competencies.map((c) => <span key={c} className="chip">{c}</span>)}</div></Panel>
                    )}
                    <Panel title="👥 People in this role">
                      {active.filter((e) => e.data.role_id === role.id).map((e) => <div key={e.id} className="hr-line"><span>{e.data.name}</span><span className="hint">{e.data.code}</span></div>)}
                      {!active.some((e) => e.data.role_id === role.id) && <div className="hint">Nobody yet — set the job role in the Employee master.</div>}
                    </Panel>
                  </div>
                </div>
                <Panel title="✨ Change with AI or edit by hand">
                  <div className="row">
                    <input className="input grow" value={ctx} onChange={(e) => setCtx(e.target.value)} placeholder="e.g. Add a KRA for collections; targets should be quarterly; we use Tally" />
                    <button className="btn btn-primary" onClick={regen} disabled={busy}>{busy ? <span className="spinner" /> : '✨'} {ctx ? 'Update with this context' : 'Regenerate'}</button>
                    <button className="btn btn-soft" onClick={startEdit}>✏️ Edit by hand</button>
                  </div>
                </Panel>
                {role.data.jd && (
                  <Panel title="📄 Job description"><p style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.6 }}>{role.data.jd}</p></Panel>
                )}
              </>
            )}
          </>
        )}
      </div>
      {edit && <RoleModal role={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={(it) => setSel(it.id)} />}
    </div>
  );
}
