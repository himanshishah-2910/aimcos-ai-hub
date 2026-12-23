'use client';
import { useMemo, useState } from 'react';
import { useHub } from '@/components/Shell';
import { CODES, inr, inWords, monthKey, monthLabel, payslip, shiftMonth } from '@/lib/hrcalc';
import { Avatar, DeptSelect, EmpSelect, Empty, HRChart, Modal, Panel, Stat, useHR, downloadExcel, printHtml, esc, fmtDate } from './common';

export function payslipHtml(p, emp, H) {
  const st = H.settings;
  const d = emp.data;
  const row = (a, b) => `<tr><td>${esc(a)}</td><td class="r">${b}</td></tr>`;
  const earn = [
    ['Basic', p.earn.basic], ['DA', p.earn.da], ['HRA', p.earn.hra], ['Conveyance', p.earn.conveyance], ['Special allowance', p.earn.special], ['Other allowance', p.earn.other], ['Bonus / incentive', p.earn.bonus],
  ].filter(([, v]) => v);
  const ded = [['Provident Fund (employee)', p.ded.pf], ['ESI (employee)', p.ded.esi], ['Professional Tax', p.ded.pt], ['TDS (income tax)', p.ded.tds], ['Advance recovery', p.ded.advance], ['Other deduction', p.ded.other]].filter(([, v]) => v);
  const c = p.counts || {};
  return `<div style="border:1px solid #cbd5e1;border-radius:8px;padding:18px 20px;page-break-after:always">
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
    <div><h1>${esc(st.company)}</h1><div class="sub">${esc(st.address || '')}</div></div>
    <div style="text-align:right"><b style="font-size:15px">SALARY SLIP</b><div class="sub">${esc(monthLabel(p.month))}</div></div>
  </div>
  <div class="bar"></div>
  <table><tbody>
   <tr><th>Employee</th><td>${esc(d.name)} (${esc(d.code)})</td><th>Department</th><td>${esc(H.deptName(d.dept_id))}</td></tr>
   <tr><th>Designation</th><td>${esc(d.designation || '')}</td><th>Date of joining</th><td>${esc(fmtDate(d.doj))}</td></tr>
   <tr><th>PAN</th><td>${esc(d.pan || '—')}</td><th>UAN / ESIC</th><td>${esc(d.uan || '—')} / ${esc(d.esic || '—')}</td></tr>
   <tr><th>Bank</th><td>${esc(d.bank?.name || '—')}</td><th>Account / IFSC</th><td>${esc(d.bank?.account || '—')} / ${esc(d.bank?.ifsc || '—')}</td></tr>
  </tbody></table>
  <h2>Attendance</h2>
  <table><tbody><tr>
   <th>Days in month</th><td>${p.days}</td><th>Paid days</th><td>${p.paid_days}</td><th>Unpaid (A + LWP + ½HD)</th><td>${p.unpaid_days}</td></tr>
   <tr><th>Present</th><td>${c.P || 0}</td><th>Half days</th><td>${c.HD || 0}</td><th>Absent</th><td>${c.A || 0}</td></tr>
   <tr><th>Sick / Paid / Earned leave</th><td>${c.SL || 0} / ${c.PL || 0} / ${c.EL || 0}</td><th>LWP</th><td>${c.LWP || 0}</td><th>Weekly off + holidays</th><td>${(c.WO || 0) + (c.H || 0)}</td></tr>
  </tbody></table>
  <div style="display:flex;gap:14px">
   <div style="flex:1"><h2>Earnings</h2><table><tbody>${earn.map(([a, b]) => row(a, inr(b))).join('')}<tr><th>Gross earnings</th><th class="r">${inr(p.gross)}</th></tr></tbody></table></div>
   <div style="flex:1"><h2>Deductions</h2><table><tbody>${ded.map(([a, b]) => row(a, inr(b))).join('') || row('—', '₹0')}<tr><th>Total deductions</th><th class="r">${inr(p.total_ded)}</th></tr></tbody></table></div>
  </div>
  <div style="background:#eef2f8;border-radius:8px;padding:12px 14px;margin-top:6px;display:flex;justify-content:space-between;align-items:center">
    <div><b style="font-size:16px">Net pay: ${inr(p.net)}</b><div class="sub" style="margin:2px 0 0">Rupees ${esc(inWords(p.net))} only</div></div>
    <div class="sub" style="text-align:right;margin:0">Employer contribution: PF ${inr(p.employer.pf)} · ESI ${inr(p.employer.esi)}<br/>Cost to company this month: ${inr(p.ctc)}</div>
  </div>
  <p class="sub" style="margin-top:10px;font-size:10.5px">PF on wages of ${inr(Math.min(p.wages, st.pf_ceiling))} (wages = Basic + DA, not less than ${st.wage_min_pct}% of pay; ceiling ${inr(st.pf_ceiling)}). ESI applies when gross ≤ ${inr(st.esi_limit)}. Professional Tax as per ${esc(st.pt_state)} slab. This is a computer-generated slip.</p>
 </div>`;
}

export default function Salary() {
  const H = useHR();
  const { active, depts, raw, settings: st, save, attOf, empById, deptById } = H;
  const { toast } = useHub();
  const [month, setMonth] = useState(shiftMonth(monthKey(), -1));
  const [dept, setDept] = useState('');
  const [slip, setSlip] = useState(null);
  const [histEmp, setHistEmp] = useState('');
  const payrolls = raw.hr_payroll || [];
  const pr = payrolls.find((x) => x.data.month === month);
  const locked = pr?.data.status === 'Paid';
  const extras = pr?.data.extras || {};
  const att = attOf(month);

  const rows = useMemo(() => {
    if (locked) return (pr.data.rows || []).map((r) => ({ ...r, emp: empById[r.emp_id] })).filter((r) => r.emp);
    return active.filter((e) => !e.data.doj || e.data.doj.slice(0, 7) <= month).map((e) => ({ ...payslip(e, month, att, st, extras[e.id]), emp: e }));
  }, [locked, pr, active, month, att, st, extras, empById]);
  const shown = rows.filter((r) => !dept || r.emp.data.dept_id === dept);
  const tot = (f) => shown.reduce((a, r) => a + f(r), 0);
  const T = { gross: tot((r) => r.gross), net: tot((r) => r.net), pf: tot((r) => r.ded.pf), esi: tot((r) => r.ded.esi), pt: tot((r) => r.ded.pt), tds: tot((r) => r.ded.tds), adv: tot((r) => r.ded.advance + r.ded.other), er: tot((r) => r.employer.pf + r.employer.esi), ded: tot((r) => r.total_ded) };

  const setExtra = async (empId, key, val) => {
    const ex = { ...extras, [empId]: { ...(extras[empId] || {}), [key]: Number(val) || 0 } };
    await save('hr_payroll', { ...(pr?.data || { month, status: 'Draft' }), month, extras: ex }, pr?.id);
  };
  const lock = async () => {
    if (!confirm(`Lock the ${monthLabel(month)} payroll and mark it as paid? Attendance changes after this will not change these slips.`)) return;
    const snap = rows.map(({ emp, ...r }) => r);
    await save('hr_payroll', { ...(pr?.data || {}), month, extras, status: 'Paid', paid_on: new Date().toISOString(), rows: snap, totals: { gross: T.gross, net: T.net, employer: T.er, count: snap.length } }, pr?.id);
    toast(`${monthLabel(month)} payroll locked as paid ✓`, 'ok');
  };
  const unlock = async () => {
    if (!confirm('Unlock this payroll? Slips will be recalculated from current attendance.')) return;
    await save('hr_payroll', { ...pr.data, status: 'Draft', rows: [] }, pr.id);
  };

  const exportRegister = () =>
    downloadExcel(`Salary register ${monthLabel(month)}`, [
      {
        name: 'Salary register',
        rows: shown.map((r) => ({
          Code: r.emp.data.code, Name: r.emp.data.name, Department: H.deptName(r.emp.data.dept_id), 'Days': r.days, 'Paid days': r.paid_days,
          Basic: r.earn.basic, DA: r.earn.da, HRA: r.earn.hra, Conveyance: r.earn.conveyance, Special: r.earn.special, Other: r.earn.other, Bonus: r.earn.bonus,
          'Gross earned': r.gross, 'PF (emp)': r.ded.pf, 'ESI (emp)': r.ded.esi, PT: r.ded.pt, TDS: r.ded.tds, Advance: r.ded.advance, 'Other ded.': r.ded.other,
          'Total deductions': r.total_ded, 'Net pay': r.net, 'PF (employer)': r.employer.pf, 'ESI (employer)': r.employer.esi, CTC: r.ctc,
        })),
      },
      {
        name: 'Bank transfer',
        rows: shown.map((r) => ({ Name: r.emp.data.bank?.holder || r.emp.data.name, 'Account number': r.emp.data.bank?.account || '', IFSC: r.emp.data.bank?.ifsc || '', Bank: r.emp.data.bank?.name || '', Amount: r.net, Narration: `Salary ${monthLabel(month)}` })),
      },
      {
        name: 'PF & ESI',
        rows: shown.map((r) => ({ UAN: r.emp.data.uan || '', ESIC: r.emp.data.esic || '', Name: r.emp.data.name, 'PF wages': Math.min(r.wages, st.pf_ceiling), 'PF employee': r.ded.pf, 'PF employer': r.employer.pf, 'ESI gross': r.ded.esi ? r.gross : 0, 'ESI employee': r.ded.esi, 'ESI employer': r.employer.esi })),
      },
    ]);
  const allSlips = () => {
    try {
      printHtml(`Payslips ${monthLabel(month)}`, shown.map((r) => payslipHtml(r, r.emp, H)).join(''));
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  // trend: last 6 months
  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const trend = trendMonths.map((m) => {
    const p = payrolls.find((x) => x.data.month === m);
    if (p?.data.status === 'Paid') return p.data.totals?.net || (p.data.rows || []).reduce((a, r) => a + r.net, 0);
    if (m === month) return T.net;
    return 0;
  });
  const byDept = depts.map((d) => shown.filter((r) => r.emp.data.dept_id === d.id).reduce((a, r) => a + r.net, 0));

  const histRows = histEmp
    ? payrolls
        .filter((p) => p.data.status === 'Paid')
        .map((p) => ({ month: p.data.month, r: (p.data.rows || []).find((r) => r.emp_id === histEmp), paid_on: p.data.paid_on }))
        .filter((x) => x.r)
        .sort((a, b) => a.month.localeCompare(b.month))
    : [];

  return (
    <div className="hr-stack">
      <div className="row hr-toolbar">
        <div className="hr-month">
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>{monthLabel(month)}</b>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <DeptSelect value={dept} onChange={setDept} style={{ maxWidth: 230 }} />
        <span className={`chip ${locked ? 'chip-ok' : 'chip-warn'}`} style={{ fontSize: '0.95rem' }}>{locked ? `✓ Paid on ${fmtDate(pr.data.paid_on)}` : 'Draft — calculated live from attendance'}</span>
        <div className="row" style={{ marginLeft: 'auto', gap: 8 }}>
          <button className="btn btn-soft" onClick={exportRegister}>⬇ Excel (register + bank + PF/ESI)</button>
          <button className="btn btn-soft" onClick={allSlips}>🖨 All payslips (PDF)</button>
          {locked ? <button className="btn btn-ghost" onClick={unlock}>🔓 Unlock</button> : <button className="btn btn-primary" onClick={lock}>✓ Lock & mark paid</button>}
        </div>
      </div>

      <div className="hr-stats">
        <Stat icon="💰" label="Gross earned" value={inr(T.gross)} sub={`${shown.length} employees`} />
        <Stat icon="➖" label="Deductions" value={inr(T.ded)} color="#dc2626" sub={`PF ${inr(T.pf)} · ESI ${inr(T.esi)} · PT ${inr(T.pt)}`} />
        <Stat icon="🏦" label="Net pay (to bank)" value={inr(T.net)} color="#16a34a" />
        <Stat icon="🏢" label="Employer PF + ESI" value={inr(T.er)} color="#7c3aed" sub={`Total cost ${inr(T.gross + T.er)}`} />
      </div>

      <div className="hr-grid-3">
        <Panel title="📈 Net pay — last 6 months">
          <HRChart type="line" labels={trendMonths.map((m) => monthLabel(m).replace(' 20', " '"))} datasets={[{ label: 'Net pay', data: trend, color: '#2563eb' }]} height={200} money legend={false} />
        </Panel>
        <Panel title="🏢 Net pay by department">
          <HRChart type="bar" labels={depts.map((d) => d.data.name)} datasets={[{ label: 'Net pay', data: byDept, colors: depts.map((d) => d.data.color || '#2563eb') }]} height={200} money legend={false} />
        </Panel>
        <Panel title="🧾 Where the gross goes">
          <HRChart type="doughnut" labels={['Net pay', 'PF', 'ESI', 'PT', 'TDS', 'Advance/other']} datasets={[{ label: 'Amount', data: [T.net, T.pf, T.esi, T.pt, T.tds, T.adv], colors: ['#16a34a', '#2563eb', '#0891b2', '#d97706', '#dc2626', '#64748b'] }]} height={200} money />
        </Panel>
      </div>

      <Panel title={`💼 Payroll — ${monthLabel(month)}`} right={!locked && <span className="hint">Bonus / TDS / advance can be typed in the table.</span>}>
        {shown.length === 0 ? (
          <Empty icon="💼" text="No employees for this month." />
        ) : (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr>
                  <th>Employee</th><th className="r">Paid days</th><th className="r">Fixed gross</th><th className="r">Bonus</th><th className="r">Earned gross</th>
                  <th className="r">PF</th><th className="r">ESI</th><th className="r">PT</th><th className="r">TDS</th><th className="r">Advance</th><th className="r">Net pay</th><th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.emp_id}>
                    <td>
                      <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                        <Avatar name={r.emp.data.name} color={deptById[r.emp.data.dept_id]?.data.color} size={34} />
                        <div><b>{r.emp.data.name}</b><div className="hint">{r.emp.data.code} · {H.deptName(r.emp.data.dept_id)}</div></div>
                      </div>
                    </td>
                    <td className="r">
                      {r.paid_days}/{r.days}
                      {r.counts?.unmarked > 0 && !locked && <div className="hint txt-warn">{r.counts.unmarked} not marked</div>}
                    </td>
                    <td className="r">{inr(r.fixed?.gross)}</td>
                    {['bonus'].map((k) => (
                      <td key={k} className="r">{locked ? inr(r.earn.bonus) : <input className="hr-cell-in" type="number" defaultValue={extras[r.emp_id]?.bonus || ''} placeholder="0" onBlur={(e) => setExtra(r.emp_id, 'bonus', e.target.value)} />}</td>
                    ))}
                    <td className="r"><b>{inr(r.gross)}</b></td>
                    <td className="r">{inr(r.ded.pf)}</td>
                    <td className="r">{inr(r.ded.esi)}</td>
                    <td className="r">{inr(r.ded.pt)}</td>
                    {['tds', 'advance'].map((k) => (
                      <td key={k} className="r">{locked ? inr(r.ded[k]) : <input className="hr-cell-in" type="number" defaultValue={extras[r.emp_id]?.[k] || ''} placeholder="0" onBlur={(e) => setExtra(r.emp_id, k, e.target.value)} />}</td>
                    ))}
                    <td className="r"><b className="txt-ok">{inr(r.net)}</b></td>
                    <td><button className="btn btn-soft btn-sm" onClick={() => setSlip(r)}>🧾 Slip</button></td>
                  </tr>
                ))}
                <tr className="tot">
                  <td>Total</td><td></td><td className="r">{inr(tot((r) => r.fixed?.gross || 0))}</td><td className="r">{inr(tot((r) => r.earn.bonus))}</td><td className="r">{inr(T.gross)}</td>
                  <td className="r">{inr(T.pf)}</td><td className="r">{inr(T.esi)}</td><td className="r">{inr(T.pt)}</td><td className="r">{inr(T.tds)}</td><td className="r">{inr(tot((r) => r.ded.advance))}</td><td className="r">{inr(T.net)}</td><td></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="📜 Employee salary history" right={<EmpSelect value={histEmp} onChange={setHistEmp} style={{ minWidth: 300 }} />}>
        {!histEmp ? (
          <Empty icon="📜" text="Choose an employee to see every month that was paid." />
        ) : histRows.length === 0 ? (
          <Empty icon="📜" text="No paid months yet for this employee." />
        ) : (
          <div className="hr-grid-2">
            <HRChart type="bar" labels={histRows.map((x) => monthLabel(x.month))} datasets={[{ label: 'Net pay', data: histRows.map((x) => x.r.net), color: '#16a34a' }, { label: 'Deductions', data: histRows.map((x) => x.r.total_ded), color: '#dc2626' }]} height={220} money />
            <table className="hr-table compact">
              <thead><tr><th>Month</th><th className="r">Paid days</th><th className="r">Gross</th><th className="r">Net</th><th>Paid on</th><th></th></tr></thead>
              <tbody>
                {histRows.map((x) => (
                  <tr key={x.month}>
                    <td>{monthLabel(x.month)}</td><td className="r">{x.r.paid_days}</td><td className="r">{inr(x.r.gross)}</td><td className="r"><b>{inr(x.r.net)}</b></td><td>{fmtDate(x.paid_on)}</td>
                    <td><button className="btn btn-soft btn-sm" onClick={() => setSlip({ ...x.r, emp: empById[histEmp] })}>🧾</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {slip && (
        <Modal
          title={`Salary slip — ${slip.emp.data.name} · ${monthLabel(slip.month)}`}
          onClose={() => setSlip(null)}
          wide
          footer={<button className="btn btn-primary" onClick={() => printHtml(`Payslip ${slip.emp.data.name} ${monthLabel(slip.month)}`, payslipHtml(slip, slip.emp, H))}>🖨 Download PDF</button>}
        >
          <SlipView p={slip} />
        </Modal>
      )}
    </div>
  );
}

function SlipView({ p }) {
  const c = p.counts || {};
  const items = (o) => Object.entries(o).filter(([, v]) => v);
  const L = { basic: 'Basic', da: 'DA', hra: 'HRA', conveyance: 'Conveyance', special: 'Special allowance', other: 'Other allowance', bonus: 'Bonus', pf: 'PF (employee)', esi: 'ESI (employee)', pt: 'Professional Tax', tds: 'TDS', advance: 'Advance', };
  return (
    <div className="hr-slip">
      <div className="hr-slip-att">
        {['P', 'HD', 'A', 'SL', 'PL', 'EL', 'LWP', 'WO', 'H'].map((k) => (
          <div key={k} style={{ background: CODES[k].bg, color: CODES[k].color }}><b>{c[k] || 0}</b><small>{CODES[k].label}</small></div>
        ))}
      </div>
      <div className="hr-grid-2">
        <div>
          <h3>Earnings</h3>
          {items(p.earn).map(([k, v]) => <div key={k} className="hr-line"><span>{L[k] || k}</span><b>{inr(v)}</b></div>)}
          <div className="hr-line tot"><span>Gross earned ({p.paid_days}/{p.days} days)</span><b>{inr(p.gross)}</b></div>
        </div>
        <div>
          <h3>Deductions</h3>
          {items(p.ded).map(([k, v]) => <div key={k} className="hr-line"><span>{L[k] || k}</span><b>{inr(v)}</b></div>)}
          <div className="hr-line tot"><span>Total deductions</span><b>{inr(p.total_ded)}</b></div>
        </div>
      </div>
      <div className="hr-net">
        <div><small>Net pay</small><b>{inr(p.net)}</b><em>Rupees {inWords(p.net)} only</em></div>
        <div className="hint">Employer PF {inr(p.employer.pf)} · ESI {inr(p.employer.esi)} · CTC {inr(p.ctc)}</div>
      </div>
    </div>
  );
}
