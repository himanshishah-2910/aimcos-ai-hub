'use client';
import { useMemo, useState } from 'react';
import { useHub } from '@/components/Shell';
import { autoStructure, inr, maskId, salaryOf } from '@/lib/hrcalc';
import { Avatar, COLORS, DeptSelect, Empty, Field, HRChart, Modal, Panel, Stat, useHR, fmtDate } from './common';

const BLANK_EMP = {
  code: '',
  name: '',
  gender: 'Male',
  dob: '',
  phone: '',
  email: '',
  address: '',
  emergency: '',
  dept_id: '',
  role_id: '',
  designation: '',
  doj: '',
  type: 'Full-time',
  status: 'Active',
  manager_id: '',
  aadhaar: '',
  pan: '',
  uan: '',
  esic: '',
  bank: { name: '', account: '', ifsc: '', branch: '', holder: '' },
  salary: autoStructure(20000),
  pf_applicable: true,
  esi_applicable: true,
};

function EmpModal({ emp, onClose }) {
  const { save, depts, roles, active, emps } = useHR();
  const { toast } = useHub();
  const nextCode = useMemo(() => {
    const n = emps.reduce((m, e) => Math.max(m, parseInt(String(e.data.code || '').replace(/\D/g, ''), 10) || 0), 0);
    return `EMP${String(n + 1).padStart(3, '0')}`;
  }, [emps]);
  const [f, setF] = useState(() => (emp ? { ...BLANK_EMP, ...emp.data, bank: { ...BLANK_EMP.bank, ...(emp.data.bank || {}) }, salary: { ...BLANK_EMP.salary, ...(emp.data.salary || {}) } } : { ...BLANK_EMP, code: nextCode }));
  const [tab, setTab] = useState('personal');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setBank = (k, v) => setF((x) => ({ ...x, bank: { ...x.bank, [k]: v } }));
  const setSal = (k, v) => setF((x) => ({ ...x, salary: { ...x.salary, [k]: Number(v) || 0 } }));
  const gross = salaryOf({ data: f }).gross;
  const [grossIn, setGrossIn] = useState(gross);
  const deptRoles = roles.filter((r) => !f.dept_id || r.data.dept_id === f.dept_id);
  const errors = [];
  if (f.aadhaar && !/^\d{12}$/.test(f.aadhaar.replace(/\s/g, ''))) errors.push('Aadhaar must be 12 digits');
  if (f.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(f.pan.toUpperCase())) errors.push('PAN format is ABCDE1234F');
  if (f.bank.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f.bank.ifsc.toUpperCase())) errors.push('IFSC format is ABCD0123456');

  const submit = async () => {
    if (!f.name.trim() || !f.dept_id) return toast('Name and department are required', 'error');
    if (errors.length) return toast(errors[0], 'error');
    setBusy(true);
    try {
      const role = roles.find((r) => r.id === f.role_id);
      await save('hr_emp', { ...f, name: f.name.trim(), pan: f.pan.toUpperCase(), bank: { ...f.bank, ifsc: f.bank.ifsc.toUpperCase() }, designation: f.designation || role?.data.title || '' }, emp?.id);
      toast(emp ? 'Employee updated ✓' : 'Employee added ✓', 'ok');
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const TABS = [
    ['personal', '👤 Personal'],
    ['job', '💼 Job'],
    ['ids', '🪪 Aadhaar / PAN / PF'],
    ['bank', '🏦 Bank'],
    ['salary', '💰 Salary'],
  ];
  return (
    <Modal
      title={emp ? `Edit employee — ${emp.data.name}` : 'Add employee'}
      onClose={onClose}
      wide
      footer={
        <>
          {errors.length > 0 && <span className="chip chip-bad">{errors[0]}</span>}
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? <span className="spinner" /> : '💾'} Save employee</button>
        </>
      }
    >
      <div className="hr-subtabs">
        {TABS.map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'personal' && (
        <div className="hr-form">
          <Field label="Employee code"><input className="input" value={f.code} onChange={(e) => set('code', e.target.value)} /></Field>
          <Field label="Full name *" span={2}><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Priya Shah" /></Field>
          <Field label="Gender"><select className="select" value={f.gender} onChange={(e) => set('gender', e.target.value)}><option>Male</option><option>Female</option><option>Other</option></select></Field>
          <Field label="Date of birth"><input className="input" type="date" value={f.dob} onChange={(e) => set('dob', e.target.value)} /></Field>
          <Field label="Mobile"><input className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="98xxxxxxxx" /></Field>
          <Field label="E-mail" span={2}><input className="input" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Emergency contact"><input className="input" value={f.emergency} onChange={(e) => set('emergency', e.target.value)} placeholder="Name · number" /></Field>
          <Field label="Address" span={3}><textarea className="textarea" style={{ minHeight: 70 }} value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
        </div>
      )}
      {tab === 'job' && (
        <div className="hr-form">
          <Field label="Department *"><DeptSelect value={f.dept_id} onChange={(v) => set('dept_id', v)} allowAll={false} /></Field>
          <Field label="Job role (from KRA/KPI tab)">
            <select className="select" value={f.role_id} onChange={(e) => set('role_id', e.target.value)}>
              <option value="">— none —</option>
              {deptRoles.map((r) => <option key={r.id} value={r.id}>{r.data.title}</option>)}
            </select>
          </Field>
          <Field label="Designation"><input className="input" value={f.designation} onChange={(e) => set('designation', e.target.value)} placeholder="Shown on payslip" /></Field>
          <Field label="Date of joining"><input className="input" type="date" value={f.doj} onChange={(e) => set('doj', e.target.value)} /></Field>
          <Field label="Employment type"><select className="select" value={f.type} onChange={(e) => set('type', e.target.value)}><option>Full-time</option><option>Contract</option><option>Intern</option><option>Part-time</option></select></Field>
          <Field label="Status"><select className="select" value={f.status} onChange={(e) => set('status', e.target.value)}><option>Active</option><option>On notice</option><option>Left</option></select></Field>
          <Field label="Reports to">
            <select className="select" value={f.manager_id} onChange={(e) => set('manager_id', e.target.value)}>
              <option value="">— none —</option>
              {active.filter((e) => e.id !== emp?.id).map((e) => <option key={e.id} value={e.id}>{e.data.name}</option>)}
            </select>
          </Field>
        </div>
      )}
      {tab === 'ids' && (
        <div className="hr-form">
          <Field label="Aadhaar number" hint="12 digits"><input className="input" value={f.aadhaar} onChange={(e) => set('aadhaar', e.target.value)} placeholder="1234 5678 9012" /></Field>
          <Field label="PAN" hint="ABCDE1234F"><input className="input" value={f.pan} onChange={(e) => set('pan', e.target.value.toUpperCase())} /></Field>
          <Field label="UAN (PF)"><input className="input" value={f.uan} onChange={(e) => set('uan', e.target.value)} /></Field>
          <Field label="ESIC number"><input className="input" value={f.esic} onChange={(e) => set('esic', e.target.value)} /></Field>
        </div>
      )}
      {tab === 'bank' && (
        <div className="hr-form">
          <Field label="Account holder name"><input className="input" value={f.bank.holder} onChange={(e) => setBank('holder', e.target.value)} placeholder={f.name} /></Field>
          <Field label="Bank name"><input className="input" value={f.bank.name} onChange={(e) => setBank('name', e.target.value)} placeholder="e.g. HDFC Bank" /></Field>
          <Field label="Account number"><input className="input" value={f.bank.account} onChange={(e) => setBank('account', e.target.value)} /></Field>
          <Field label="IFSC"><input className="input" value={f.bank.ifsc} onChange={(e) => setBank('ifsc', e.target.value.toUpperCase())} /></Field>
          <Field label="Branch" span={2}><input className="input" value={f.bank.branch} onChange={(e) => setBank('branch', e.target.value)} /></Field>
        </div>
      )}
      {tab === 'salary' && (
        <div>
          <div className="row hr-gross">
            <Field label="Monthly gross salary (₹)"><input className="input" type="number" value={grossIn} onChange={(e) => setGrossIn(e.target.value)} /></Field>
            <button className="btn btn-soft" onClick={() => setF((x) => ({ ...x, salary: autoStructure(grossIn) }))}>⚖ Auto-split (Basic 50%)</button>
            <span className="hint">Labour Codes: Basic + DA should be at least 50% of total pay.</span>
          </div>
          <div className="hr-form">
            {[['basic', 'Basic'], ['da', 'DA'], ['hra', 'HRA'], ['conveyance', 'Conveyance'], ['special', 'Special allowance'], ['other', 'Other allowance']].map(([k, l]) => (
              <Field key={k} label={`${l} (₹/month)`}><input className="input" type="number" value={f.salary[k]} onChange={(e) => setSal(k, e.target.value)} /></Field>
            ))}
          </div>
          <div className="row" style={{ gap: 20 }}>
            <label className="hr-check"><input type="checkbox" checked={f.pf_applicable} onChange={(e) => set('pf_applicable', e.target.checked)} /> PF applicable</label>
            <label className="hr-check"><input type="checkbox" checked={f.esi_applicable} onChange={(e) => set('esi_applicable', e.target.checked)} /> ESI applicable (only if gross ≤ ₹21,000)</label>
            <span className="chip" style={{ fontSize: '1rem' }}>Gross {inr(gross)} / month · {inr(gross * 12)} / year</span>
            {(f.salary.basic + f.salary.da) < gross * 0.5 && <span className="chip chip-warn">Basic + DA is below 50% of gross</span>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function DeptModal({ dept, onClose }) {
  const { save, active } = useHR();
  const { toast } = useHub();
  const [f, setF] = useState(dept ? { ...dept.data } : { name: '', head_id: '', description: '', color: COLORS[Math.floor(Math.random() * COLORS.length)] });
  return (
    <Modal
      title={dept ? 'Edit department' : 'New department'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              if (!f.name.trim()) return toast('Department name is required', 'error');
              await save('hr_dept', { ...f, name: f.name.trim() }, dept?.id);
              toast('Saved ✓', 'ok');
              onClose();
            }}
          >
            💾 Save
          </button>
        </>
      }
    >
      <div className="hr-form">
        <Field label="Department name *" span={2}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Sales" /></Field>
        <Field label="Colour"><input type="color" className="input" style={{ height: 48, padding: 4 }} value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Field>
        <Field label="Head of department" span={3}>
          <select className="select" value={f.head_id} onChange={(e) => setF({ ...f, head_id: e.target.value })}>
            <option value="">— none —</option>
            {active.map((e) => <option key={e.id} value={e.id}>{e.data.name}</option>)}
          </select>
        </Field>
        <Field label="Description" span={3}><textarea className="textarea" style={{ minHeight: 70 }} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function Masters() {
  const { depts, emps, active, deptById, deptName, empName, remove } = useHR();
  const { toast } = useHub();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('Active');
  const [editEmp, setEditEmp] = useState(null);
  const [editDept, setEditDept] = useState(null);
  const [view, setView] = useState(null);

  const list = emps.filter((e) => (!dept || e.data.dept_id === dept) && (!status || (status === 'Active' ? e.data.status !== 'Left' : e.data.status === status)) && (!q || [e.data.name, e.data.code, e.data.designation, e.data.phone, e.data.email].join(' ').toLowerCase().includes(q.toLowerCase())));
  const payroll = active.reduce((a, e) => a + salaryOf(e).gross, 0);
  const byDept = depts.map((d) => ({ d, n: active.filter((e) => e.data.dept_id === d.id).length, cost: active.filter((e) => e.data.dept_id === d.id).reduce((a, e) => a + salaryOf(e).gross, 0) }));
  const gender = ['Male', 'Female', 'Other'].map((g) => active.filter((e) => (e.data.gender || 'Male') === g).length);

  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="👥" label="Active employees" value={active.length} sub={`${emps.length - active.length} left / inactive`} />
        <Stat icon="🏢" label="Departments" value={depts.length} color="#7c3aed" />
        <Stat icon="💰" label="Monthly payroll (gross)" value={inr(payroll)} color="#16a34a" sub={`${inr(payroll * 12)} / year`} />
        <Stat icon="🆕" label="Joined this year" value={active.filter((e) => String(e.data.doj || '').startsWith(String(new Date().getFullYear()))).length} color="#d97706" />
      </div>

      <div className="hr-grid-2">
        <Panel title="🏢 Departments" right={<button className="btn btn-primary btn-sm" onClick={() => setEditDept({})}>➕ Department</button>}>
          {depts.length === 0 && <Empty icon="🏢" text="No departments yet." />}
          <div className="hr-depts">
            {byDept.map(({ d, n, cost }) => (
              <div key={d.id} className="hr-dept" style={{ '--dc': d.data.color || '#2563eb' }}>
                <div className="hr-dept-top">
                  <b>{d.data.name}</b>
                  <div className="row" style={{ gap: 4 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditDept(d)}>✏️</button>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={async () => {
                        if (n) return toast('Move or remove its employees first', 'error');
                        if (confirm(`Delete department ${d.data.name}?`)) await remove('hr_dept', d.id);
                      }}
                    >
                      🗑
                    </button>
                  </div>
                </div>
                <div className="hint">{d.data.description || '—'}</div>
                <div className="hr-dept-nums">
                  <span><b>{n}</b> people</span>
                  <span><b>{inr(cost)}</b> / month</span>
                </div>
                {d.data.head_id && <div className="hint">Head: {empName(d.data.head_id)}</div>}
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="📊 Headcount by department">
          <HRChart type="bar" labels={byDept.map((x) => x.d.data.name)} datasets={[{ label: 'Employees', data: byDept.map((x) => x.n), colors: byDept.map((x) => x.d.data.color || '#2563eb') }]} height={210} legend={false} />
          <div className="hr-grid-2" style={{ marginTop: 10 }}>
            <HRChart type="doughnut" labels={['Male', 'Female', 'Other']} datasets={[{ label: 'Gender', data: gender, colors: ['#2563eb', '#db2777', '#d97706'] }]} height={150} />
            <HRChart type="doughnut" labels={byDept.map((x) => x.d.data.name)} datasets={[{ label: 'Payroll', data: byDept.map((x) => x.cost), colors: byDept.map((x) => x.d.data.color || '#2563eb') }]} height={150} money />
          </div>
        </Panel>
      </div>

      <Panel
        title="👥 Employee master"
        right={<button className="btn btn-primary" onClick={() => setEditEmp({})}>➕ Add employee</button>}
      >
        <div className="row hr-filters">
          <input className="input grow" placeholder="🔍 Search name, code, mobile, e-mail…" value={q} onChange={(e) => setQ(e.target.value)} />
          <DeptSelect value={dept} onChange={setDept} style={{ maxWidth: 220 }} />
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 160 }}>
            <option value="">All status</option>
            <option>Active</option>
            <option>On notice</option>
            <option>Left</option>
          </select>
        </div>
        {list.length === 0 ? (
          <Empty icon="👥" text="No employees match." />
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr><th>Employee</th><th>Department</th><th>Designation</th><th>Joined</th><th>Mobile</th><th>Aadhaar</th><th>PAN</th><th>Bank A/c</th><th className="r">Gross / month</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id} onClick={() => setView(e)} style={{ cursor: 'pointer' }}>
                    <td>
                      <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                        <Avatar name={e.data.name} color={deptById[e.data.dept_id]?.data.color} size={36} />
                        <div><b>{e.data.name}</b><div className="hint">{e.data.code}</div></div>
                      </div>
                    </td>
                    <td>{deptName(e.data.dept_id)}</td>
                    <td>{e.data.designation || '—'}</td>
                    <td>{fmtDate(e.data.doj)}</td>
                    <td>{e.data.phone || '—'}</td>
                    <td>{maskId(e.data.aadhaar)}</td>
                    <td>{maskId(e.data.pan, 4)}</td>
                    <td>{maskId(e.data.bank?.account)}</td>
                    <td className="r">{inr(salaryOf(e).gross)}</td>
                    <td><span className={`chip ${e.data.status === 'Left' ? 'chip-bad' : e.data.status === 'On notice' ? 'chip-warn' : 'chip-ok'}`}>{e.data.status || 'Active'}</span></td>
                    <td onClick={(ev) => ev.stopPropagation()}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditEmp(e)}>✏️</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {view && (
        <Modal title={view.data.name} onClose={() => setView(null)} wide footer={<button className="btn btn-primary" onClick={() => { setEditEmp(view); setView(null); }}>✏️ Edit</button>}>
          <div className="hr-profile">
            <div className="hr-profile-head">
              <Avatar name={view.data.name} color={deptById[view.data.dept_id]?.data.color} size={72} />
              <div>
                <h2 style={{ margin: 0 }}>{view.data.name}</h2>
                <div className="hint" style={{ fontSize: '1rem' }}>{view.data.code} · {view.data.designation} · {deptName(view.data.dept_id)}</div>
              </div>
            </div>
            <div className="hr-kv">
              {[
                ['Joined', fmtDate(view.data.doj)], ['Type', view.data.type], ['Status', view.data.status], ['Reports to', view.data.manager_id ? empName(view.data.manager_id) : '—'],
                ['Date of birth', fmtDate(view.data.dob)], ['Gender', view.data.gender], ['Mobile', view.data.phone], ['E-mail', view.data.email],
                ['Aadhaar', view.data.aadhaar], ['PAN', view.data.pan], ['UAN', view.data.uan], ['ESIC', view.data.esic],
                ['Bank', view.data.bank?.name], ['Account no.', view.data.bank?.account], ['IFSC', view.data.bank?.ifsc], ['Branch', view.data.bank?.branch],
                ['Gross / month', inr(salaryOf(view).gross)], ['Basic', inr(view.data.salary?.basic)], ['HRA', inr(view.data.salary?.hra)], ['PF / ESI', `${view.data.pf_applicable !== false ? 'PF ✓' : 'No PF'} · ${view.data.esi_applicable !== false ? 'ESI ✓' : 'No ESI'}`],
                ['Address', view.data.address], ['Emergency', view.data.emergency],
              ].map(([k, v]) => (
                <div key={k}><small>{k}</small><b>{v || '—'}</b></div>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {editEmp && <EmpModal emp={editEmp.id ? editEmp : null} onClose={() => setEditEmp(null)} />}
      {editDept && <DeptModal dept={editDept.id ? editDept : null} onClose={() => setEditDept(null)} />}
    </div>
  );
}
