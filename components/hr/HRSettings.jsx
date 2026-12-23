'use client';
import { useState } from 'react';
import { useHub, apiFetch } from '@/components/Shell';
import { DEFAULT_SETTINGS } from '@/lib/hrcalc';
import { Field, Panel, useHR, fmtDate } from './common';


const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function HRSettings() {
  const { settings, settingsRec, save, reload } = useHR();
  const [busy, setBusy] = useState(false);
  const resetDemo = async () => {
    if (!confirm('This deletes ALL HR data (employees, attendance, payroll, trainings, grievances, SOPs) and loads the demo company again. Continue?')) return;
    setBusy(true);
    try { await apiFetch('/api/hr/seed', { body: { reset: true } }); toast('Demo data loaded again'); await reload(); } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const { toast } = useHub();
  const [f, setF] = useState(() => JSON.parse(JSON.stringify(settings)));
  const [h, setH] = useState({ date: '', name: '' });
  const num = (k) => (e) => setF({ ...f, [k]: Number(e.target.value) });
  const submit = async () => {
    await save('hr_settings', f, settingsRec?.id);
    toast('HR settings saved ✓', 'ok');
  };
  return (
    <div className="hr-stack">
      <div className="hr-grid-2">
        <Panel title="🏢 Company (shown on payslips & reports)">
          <Field label="Company name"><input className="input" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
          <Field label="Address"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Weekly off">
            <div className="row" style={{ gap: 6 }}>
              {DAYS.map((d, i) => (
                <label key={d} className={`hr-daychip ${f.weekly_off.includes(i) ? 'on' : ''}`}>
                  <input type="checkbox" checked={f.weekly_off.includes(i)} onChange={(e) => setF({ ...f, weekly_off: e.target.checked ? [...f.weekly_off, i] : f.weekly_off.filter((x) => x !== i) })} />
                  {d.slice(0, 3)}
                </label>
              ))}
            </div>
          </Field>
        </Panel>
        <Panel title="🌴 Yearly leave quota">
          <div className="hr-form">
            {[['SL', 'Sick leave'], ['PL', 'Paid / casual leave'], ['EL', 'Earned leave']].map(([k, l]) => (
              <Field key={k} label={`${l} (days)`}><input className="input" type="number" value={f.leave_quota[k]} onChange={(e) => setF({ ...f, leave_quota: { ...f.leave_quota, [k]: Number(e.target.value) } })} /></Field>
            ))}
          </div>
          <p className="hint">Earned leave under the OSH Code / Factories Act is 1 day for every 20 days worked; set the quota your policy gives.</p>
        </Panel>
      </div>
      <Panel title="⚖ Statutory payroll rules (India)">
        <div className="hr-form four">
          <Field label="PF employee %"><input className="input" type="number" step="0.01" value={f.pf_rate} onChange={num('pf_rate')} /></Field>
          <Field label="PF employer %"><input className="input" type="number" step="0.01" value={f.pf_er_rate} onChange={num('pf_er_rate')} /></Field>
          <Field label="PF wage ceiling ₹" hint="₹25,000 from 17 Sep 2026 (earlier ₹15,000)"><input className="input" type="number" value={f.pf_ceiling} onChange={num('pf_ceiling')} /></Field>
          <Field label="Wages ≥ % of pay" hint="Labour Codes: 50%"><input className="input" type="number" value={f.wage_min_pct} onChange={num('wage_min_pct')} /></Field>
          <Field label="ESI gross limit ₹"><input className="input" type="number" value={f.esi_limit} onChange={num('esi_limit')} /></Field>
          <Field label="ESI employee %"><input className="input" type="number" step="0.01" value={f.esi_emp} onChange={num('esi_emp')} /></Field>
          <Field label="ESI employer %"><input className="input" type="number" step="0.01" value={f.esi_er} onChange={num('esi_er')} /></Field>
          <Field label="Professional Tax state"><input className="input" value={f.pt_state} onChange={(e) => setF({ ...f, pt_state: e.target.value })} /></Field>
        </div>
        <b>Professional Tax slabs (monthly gross from → tax)</b>
        {f.pt_slabs.map((s, i) => (
          <div key={i} className="row" style={{ marginTop: 6 }}>
            <input className="input" type="number" style={{ width: 160 }} value={s.from} onChange={(e) => { const x = [...f.pt_slabs]; x[i] = { ...s, from: Number(e.target.value) }; setF({ ...f, pt_slabs: x }); }} />
            <span>→ ₹</span>
            <input className="input" type="number" style={{ width: 120 }} value={s.tax} onChange={(e) => { const x = [...f.pt_slabs]; x[i] = { ...s, tax: Number(e.target.value) }; setF({ ...f, pt_slabs: x }); }} />
            <button className="btn btn-ghost btn-sm" onClick={() => setF({ ...f, pt_slabs: f.pt_slabs.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn btn-soft btn-sm" onClick={() => setF({ ...f, pt_slabs: [...f.pt_slabs, { from: 0, tax: 0 }] })}>➕ Slab</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setF({ ...f, ...{ pf_rate: DEFAULT_SETTINGS.pf_rate, pf_er_rate: DEFAULT_SETTINGS.pf_er_rate, pf_ceiling: DEFAULT_SETTINGS.pf_ceiling, esi_limit: DEFAULT_SETTINGS.esi_limit, esi_emp: DEFAULT_SETTINGS.esi_emp, esi_er: DEFAULT_SETTINGS.esi_er, pt_slabs: DEFAULT_SETTINGS.pt_slabs, wage_min_pct: DEFAULT_SETTINGS.wage_min_pct, pt_state: 'Gujarat' } })}>↺ Reset to Gujarat defaults</button>
        </div>
        <p className="hint">Defaults: Gujarat PT nil below ₹12,000 and ₹200 from ₹12,000; ESI 0.75% + 3.25% when gross ≤ ₹21,000; PF 12% + 12% on wages up to the ceiling. Check with your CA before filing.</p>
      </Panel>
      <Panel title="🎉 Holidays">
        <div className="row">
          <input className="input" type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} style={{ width: 180 }} />
          <input className="input grow" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} placeholder="e.g. Diwali" />
          <button className="btn btn-soft" onClick={() => { if (!h.date) return; setF({ ...f, holidays: [...f.holidays.filter((x) => x.date !== h.date), h].sort((a, b) => a.date.localeCompare(b.date)) }); setH({ date: '', name: '' }); }}>➕ Add</button>
        </div>
        <div className="hr-hols">
          {f.holidays.map((x) => (
            <span key={x.date} className="chip">{fmtDate(x.date)} · {x.name} <button className="chip-x" onClick={() => setF({ ...f, holidays: f.holidays.filter((y) => y.date !== x.date) })}>✕</button></span>
          ))}
          {f.holidays.length === 0 && <span className="hint">No holidays added.</span>}
        </div>
      </Panel>
      <div><button className="btn btn-primary btn-lg" onClick={submit}>💾 Save HR settings</button></div>
      <Panel title="🧪 Demo data">
        <p className="hint">Before a live demo, restore the sample company (16 employees, Oct–Dec attendance, two paid payrolls, trainings, grievances, SOPs). This replaces all HR data.</p>
        <button className="btn btn-danger" disabled={busy} onClick={resetDemo}>{busy ? 'Loading… about 20 seconds' : '↺ Reset to demo data'}</button>
      </Panel>
    </div>
  );
}
