'use client';
import { useMemo, useRef, useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import { CODES, autoMark, dateKey, inr, monthKey, monthLabel, payslip, salaryOf, shiftMonth, leaveBalance } from '@/lib/hrcalc';
import { DeptSelect, EmpSelect, Empty, HRChart, Panel, useHR, downloadExcel, printHtml, tableHtml, esc, fmtDate } from './common';

const REPORTS = [
  ['att_emp', '✅ Attendance — employee-wise'],
  ['att_date', '📅 Attendance — date-wise'],
  ['att_dept', '🏢 Attendance — department-wise'],
  ['leave', '🌴 Leave report & balances'],
  ['salary', '💰 Salary register (month)'],
  ['payroll_trend', '📈 Payroll cost by month'],
  ['headcount', '👥 Employee master / headcount'],
  ['training', '🎓 Training results'],
  ['sessions', '📆 Training calendar execution'],
  ['kra', '🎯 KRA / KPI by job role'],
  ['sop', '📘 SOP register'],
  ['grievance', '🔒 Grievances (HR password)'],
];

function eachDay(from, to, fn) {
  const a = new Date(from);
  const b = new Date(to);
  for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) fn(new Date(d));
}

export default function Reports() {
  const H = useHR();
  const { active, emps, depts, attOf, settings: st, raw, deptName, empById, roles } = H;
  const { toast } = useHub();
  const now = new Date();
  const [type, setType] = useState('att_emp');
  const [from, setFrom] = useState(`${monthKey(now)}-01`);
  const [to, setTo] = useState(dateKey(now));
  const [month, setMonth] = useState(shiftMonth(monthKey(now), -1));
  const [dept, setDept] = useState('');
  const [emp, setEmp] = useState('');
  const [gPass, setGPass] = useState('');
  const [griev, setGriev] = useState(null);
  const box = useRef(null);

  const people = (type === 'headcount' ? emps : active).filter((e) => (!dept || e.data.dept_id === dept) && (!emp || e.id === emp));
  const codeOn = (e, d) => {
    const m = monthKey(d);
    return attOf(m)?.data.marks?.[e.id]?.[d.getDate()] || autoMark(m, d.getDate(), st);
  };
  const lim = new Date(Math.min(new Date(to), now));

  const R = useMemo(() => {
    const out = { rows: [], charts: [], kpis: [], title: REPORTS.find((r) => r[0] === type)[1].replace(/^\S+\s/, '') };
    if (type === 'att_emp' || type === 'att_dept') {
      const per = people.map((e) => {
        const c = { P: 0, A: 0, HD: 0, SL: 0, PL: 0, EL: 0, LWP: 0, WO: 0, H: 0, NM: 0 };
        eachDay(from, lim, (d) => {
          const k = codeOn(e, d);
          if (k) c[k]++;
          else c.NM++;
        });
        const work = c.P + c.A + c.HD + c.SL + c.PL + c.EL + c.LWP;
        return { e, c, pct: work ? Math.round(((c.P + c.HD * 0.5) / work) * 100) : 0 };
      });
      if (type === 'att_emp') {
        out.rows = per.map(({ e, c, pct }) => ({ Code: e.data.code, Employee: e.data.name, Department: deptName(e.data.dept_id), Present: c.P, 'Half day': c.HD, Absent: c.A, 'Sick leave': c.SL, 'Paid leave': c.PL, 'Earned leave': c.EL, LWP: c.LWP, 'Weekly off': c.WO, Holiday: c.H, 'Not marked': c.NM, 'Attendance %': pct }));
        out.charts = [
          { title: 'Attendance % by employee', type: 'bar', labels: per.map((x) => x.e.data.name.split(' ')[0]), datasets: [{ label: 'Attendance %', data: per.map((x) => x.pct), color: '#16a34a' }] },
          { title: 'Days by type', type: 'bar', stacked: true, labels: per.map((x) => x.e.data.name.split(' ')[0]), datasets: ['P', 'HD', 'SL', 'PL', 'EL', 'A', 'LWP'].map((k) => ({ label: CODES[k].label, data: per.map((x) => x.c[k]), color: CODES[k].color })) },
        ];
        const tot = per.reduce((a, x) => ({ P: a.P + x.c.P, A: a.A + x.c.A + x.c.LWP, L: a.L + x.c.SL + x.c.PL + x.c.EL }), { P: 0, A: 0, L: 0 });
        out.kpis = [['Employees', per.length], ['Present days', tot.P], ['Absent + LWP', tot.A], ['Leave days', tot.L], ['Avg attendance', `${per.length ? Math.round(per.reduce((a, x) => a + x.pct, 0) / per.length) : 0}%`]];
      } else {
        const rows = depts.filter((d) => !dept || d.id === dept).map((d) => {
          const xs = per.filter((x) => x.e.data.dept_id === d.id);
          const s = xs.reduce((a, x) => ({ P: a.P + x.c.P + x.c.HD * 0.5, A: a.A + x.c.A + x.c.LWP + x.c.HD * 0.5, L: a.L + x.c.SL + x.c.PL + x.c.EL }), { P: 0, A: 0, L: 0 });
          const work = s.P + s.A + s.L;
          return { d, s, n: xs.length, pct: work ? Math.round((s.P / work) * 100) : 0 };
        });
        out.rows = rows.map((r) => ({ Department: r.d.data.name, Employees: r.n, 'Present days': r.s.P, 'Leave days': r.s.L, 'Absent/LWP days': r.s.A, 'Attendance %': r.pct }));
        out.charts = [{ title: 'Attendance % by department', type: 'bar', labels: rows.map((r) => r.d.data.name), datasets: [{ label: 'Attendance %', data: rows.map((r) => r.pct), colors: rows.map((r) => r.d.data.color) }] }, { title: 'Leave days by department', type: 'doughnut', labels: rows.map((r) => r.d.data.name), datasets: [{ label: 'Leave days', data: rows.map((r) => r.s.L), colors: rows.map((r) => r.d.data.color) }] }];
      }
    }
    if (type === 'att_date') {
      const days = [];
      eachDay(from, lim, (d) => {
        const c = { P: 0, A: 0, L: 0, off: 0 };
        people.forEach((e) => {
          const k = codeOn(e, d);
          if (k === 'P') c.P++;
          else if (k === 'HD') { c.P += 0.5; c.A += 0.5; }
          else if (k === 'A' || k === 'LWP') c.A++;
          else if (['SL', 'PL', 'EL'].includes(k)) c.L++;
          else if (k) c.off++;
        });
        days.push({ d: new Date(d), c });
      });
      out.rows = days.map(({ d, c }) => ({ Date: fmtDate(d), Day: d.toLocaleDateString('en-IN', { weekday: 'short' }), Present: c.P, 'On leave': c.L, 'Absent / LWP': c.A, 'Off / holiday': c.off }));
      out.charts = [{ title: 'Daily attendance', type: 'line', labels: days.map((x) => `${x.d.getDate()}/${x.d.getMonth() + 1}`), datasets: [{ label: 'Present', data: days.map((x) => x.c.P), color: '#16a34a' }, { label: 'On leave', data: days.map((x) => x.c.L), color: '#7c3aed', fill: false }, { label: 'Absent', data: days.map((x) => x.c.A), color: '#dc2626', fill: false }] }];
    }
    if (type === 'leave') {
      const year = Number(String(from).slice(0, 4));
      const rows = people.map((e) => {
        const b = leaveBalance(e, year, H.att, st);
        return { e, b };
      });
      out.rows = rows.map(({ e, b }) => ({ Employee: e.data.name, Department: deptName(e.data.dept_id), 'SL used': b[0].used, 'SL left': b[0].left, 'PL used': b[1].used, 'PL left': b[1].left, 'EL used': b[2].used, 'EL left': b[2].left, 'LWP days': b[3].used }));
      out.charts = [{ title: `Leave used in ${year}`, type: 'bar', stacked: true, labels: rows.map((x) => x.e.data.name.split(' ')[0]), datasets: [['SL', 0], ['PL', 1], ['EL', 2], ['LWP', 3]].map(([k, i]) => ({ label: CODES[k].label, data: rows.map((x) => x.b[i].used), color: CODES[k].color })) }];
      const lv = (raw.hr_leave || []).filter((l) => (!dept || empById[l.data.emp_id]?.data.dept_id === dept) && (!emp || l.data.emp_id === emp));
      out.extra = { name: 'Leave requests', rows: lv.map((l) => ({ Employee: H.empName(l.data.emp_id), Type: CODES[l.data.half ? 'HD' : l.data.type]?.label, From: fmtDate(l.data.from), To: fmtDate(l.data.to), Reason: l.data.reason, Status: l.data.status })) };
    }
    if (type === 'salary') {
      const pr = (raw.hr_payroll || []).find((p) => p.data.month === month);
      const slips = pr?.data.status === 'Paid' ? (pr.data.rows || []).filter((r) => people.some((p) => p.id === r.emp_id)) : people.map((e) => payslip(e, month, attOf(month), st, pr?.data.extras?.[e.id]));
      out.rows = slips.map((r) => { const e = empById[r.emp_id]; return { Code: e?.data.code, Employee: e?.data.name, Department: deptName(e?.data.dept_id), 'Paid days': r.paid_days, 'Gross earned': r.gross, PF: r.ded.pf, ESI: r.ded.esi, PT: r.ded.pt, TDS: r.ded.tds, Advance: r.ded.advance, 'Total deductions': r.total_ded, 'Net pay': r.net, 'Employer PF': r.employer.pf, 'Employer ESI': r.employer.esi, CTC: r.ctc }; });
      const sum = (k) => out.rows.reduce((a, r) => a + (r[k] || 0), 0);
      out.kpis = [['Status', pr?.data.status === 'Paid' ? 'Paid' : 'Draft'], ['Gross', inr(sum('Gross earned'))], ['Deductions', inr(sum('Total deductions'))], ['Net pay', inr(sum('Net pay'))], ['Employer cost', inr(sum('CTC'))]];
      out.charts = [{ title: 'Net pay by department', type: 'bar', money: true, labels: depts.map((d) => d.data.name), datasets: [{ label: 'Net pay', data: depts.map((d) => out.rows.filter((r) => r.Department === d.data.name).reduce((a, r) => a + r['Net pay'], 0)), colors: depts.map((d) => d.data.color) }] }, { title: 'Deductions split', type: 'doughnut', money: true, labels: ['PF', 'ESI', 'PT', 'TDS', 'Advance'], datasets: [{ label: '₹', data: [sum('PF'), sum('ESI'), sum('PT'), sum('TDS'), sum('Advance')] }] }];
      out.title = `Salary register — ${monthLabel(month)}`;
    }
    if (type === 'payroll_trend') {
      const ms = [];
      for (let m = monthKey(new Date(from)); m <= monthKey(new Date(to)); m = shiftMonth(m, 1)) ms.push(m);
      const rows = ms.map((m) => {
        const pr = (raw.hr_payroll || []).find((p) => p.data.month === m);
        const rs = pr?.data.status === 'Paid' ? pr.data.rows || [] : [];
        const f = rs.filter((r) => !dept || empById[r.emp_id]?.data.dept_id === dept);
        return { m, paid: !!rs.length, gross: f.reduce((a, r) => a + r.gross, 0), net: f.reduce((a, r) => a + r.net, 0), er: f.reduce((a, r) => a + r.employer.pf + r.employer.esi, 0), n: f.length };
      });
      out.rows = rows.map((r) => ({ Month: monthLabel(r.m), Status: r.paid ? 'Paid' : 'Not paid yet', Employees: r.n, Gross: r.gross, 'Net pay': r.net, 'Employer PF+ESI': r.er, 'Total cost': r.gross + r.er }));
      out.charts = [{ title: 'Payroll cost by month', type: 'bar', stacked: true, money: true, labels: rows.map((r) => monthLabel(r.m)), datasets: [{ label: 'Net pay', data: rows.map((r) => r.net), color: '#16a34a' }, { label: 'Deductions', data: rows.map((r) => r.gross - r.net), color: '#dc2626' }, { label: 'Employer PF+ESI', data: rows.map((r) => r.er), color: '#7c3aed' }] }];
    }
    if (type === 'headcount') {
      out.rows = people.map((e) => ({ Code: e.data.code, Name: e.data.name, Department: deptName(e.data.dept_id), Designation: e.data.designation, 'Joined': fmtDate(e.data.doj), Type: e.data.type, Status: e.data.status || 'Active', Gender: e.data.gender, Mobile: e.data.phone, 'E-mail': e.data.email, PAN: e.data.pan, Aadhaar: e.data.aadhaar, UAN: e.data.uan, Bank: e.data.bank?.name, 'Account no.': e.data.bank?.account, IFSC: e.data.bank?.ifsc, 'Gross / month': salaryOf(e).gross }));
      const years = [...new Set(emps.map((e) => String(e.data.doj || '').slice(0, 4)).filter(Boolean))].sort();
      out.charts = [
        { title: 'Headcount by department', type: 'doughnut', labels: depts.map((d) => d.data.name), datasets: [{ label: 'People', data: depts.map((d) => people.filter((e) => e.data.dept_id === d.id && e.data.status !== 'Left').length), colors: depts.map((d) => d.data.color) }] },
        { title: 'Joining year', type: 'bar', labels: years, datasets: [{ label: 'Joined', data: years.map((y) => emps.filter((e) => String(e.data.doj).startsWith(y)).length), color: '#2563eb' }] },
      ];
      out.kpis = [['Total', people.length], ['Active', people.filter((e) => e.data.status !== 'Left').length], ['Left', people.filter((e) => e.data.status === 'Left').length], ['Monthly gross', inr(people.filter((e) => e.data.status !== 'Left').reduce((a, e) => a + salaryOf(e).gross, 0))]];
    }
    if (type === 'training') {
      const xs = (raw.hr_attempt || []).filter((a) => a.data.date >= from && a.data.date.slice(0, 10) <= to && people.some((p) => p.id === a.data.emp_id));
      out.rows = xs.map((a) => ({ Date: fmtDate(a.data.date), Employee: H.empName(a.data.emp_id), Department: deptName(empById[a.data.emp_id]?.data.dept_id), Training: a.data.module_title, MCQ: `${a.data.mcq_correct}/${a.data.mcq_total}`, 'Score %': a.data.pct, Result: a.data.passed ? 'Passed' : 'Not passed', Level: a.data.analysis?.level || '' }));
      out.kpis = [['Tests', xs.length], ['Passed', xs.filter((a) => a.data.passed).length], ['Average score', `${xs.length ? Math.round(xs.reduce((s, a) => s + a.data.pct, 0) / xs.length) : 0}%`]];
      const titles = [...new Set(xs.map((a) => a.data.module_title))];
      out.charts = [{ title: 'Average score by training', type: 'bar', labels: titles.map((t) => t.slice(0, 30)), datasets: [{ label: 'Avg %', data: titles.map((t) => { const z = xs.filter((a) => a.data.module_title === t); return Math.round(z.reduce((s, a) => s + a.data.pct, 0) / z.length); }), color: '#7c3aed' }] }, { title: 'Pass / fail', type: 'doughnut', labels: ['Passed', 'Not passed'], datasets: [{ label: 'Tests', data: [xs.filter((a) => a.data.passed).length, xs.filter((a) => !a.data.passed).length], colors: ['#16a34a', '#dc2626'] }] }];
    }
    if (type === 'sessions') {
      const xs = (raw.hr_session || []).filter((s) => s.data.date >= from && s.data.date <= to);
      out.rows = xs.sort((a, b) => a.data.date.localeCompare(b.data.date)).map((s) => ({ Date: fmtDate(s.data.date), Time: s.data.time, Training: s.data.title, Trainer: s.data.trainer, Mode: s.data.mode, Status: s.data.status, Invited: (s.data.invited || []).length, Attended: (s.data.attended || []).length, 'Attendance %': (s.data.invited || []).length ? Math.round(((s.data.attended || []).length / s.data.invited.length) * 100) : '' }));
      const st2 = ['Planned', 'Done', 'Postponed', 'Cancelled'];
      out.charts = [{ title: 'Execution status', type: 'doughnut', labels: st2, datasets: [{ label: 'Sessions', data: st2.map((s) => xs.filter((x) => x.data.status === s).length), colors: ['#2563eb', '#16a34a', '#d97706', '#94a3b8'] }] }];
      out.kpis = [['Sessions', xs.length], ['Done', xs.filter((x) => x.data.status === 'Done').length]];
    }
    if (type === 'kra') {
      const rs = roles.filter((r) => !dept || r.data.dept_id === dept);
      out.rows = rs.flatMap((r) => (r.data.kras || []).flatMap((k) => (k.kpis || []).map((p) => ({ Department: deptName(r.data.dept_id), 'Job role': r.data.title, KRA: k.area, 'Weight %': k.weight, KPI: p.kpi, Target: p.target, Measure: p.measure, Frequency: p.frequency }))));
      out.charts = [{ title: 'KRAs per job role', type: 'bar', labels: rs.map((r) => r.data.title), datasets: [{ label: 'KRAs', data: rs.map((r) => (r.data.kras || []).length), color: '#2563eb' }, { label: 'People', data: rs.map((r) => active.filter((e) => e.data.role_id === r.id).length), color: '#d97706' }] }];
    }
    if (type === 'sop') {
      const ss = (raw.hr_sop || []).filter((s) => !dept || s.data.dept_id === dept);
      out.rows = ss.map((s) => ({ Department: deptName(s.data.dept_id), 'Job role': H.roleById[s.data.role_id]?.data.title || 'Whole department', SOP: s.data.title, Version: s.data.version || 1, Status: s.data.status || 'Draft', Stages: (s.data.steps || []).length, Updated: fmtDate(s.data.updated) }));
      out.charts = [{ title: 'SOPs by department', type: 'bar', labels: depts.map((d) => d.data.name), datasets: [{ label: 'SOPs', data: depts.map((d) => ss.filter((s) => s.data.dept_id === d.id).length), colors: depts.map((d) => d.data.color) }] }];
    }
    if (type === 'grievance' && griev) {
      const xs = griev.filter((g) => g.data.date.slice(0, 10) >= from && g.data.date.slice(0, 10) <= to);
      out.rows = xs.map((g) => ({ Ticket: g.data.ticket, Date: fmtDate(g.data.date), Employee: g.data.emp_name, Department: g.data.dept, Field: g.data.category, Priority: g.data.priority, Status: g.data.status, 'Resolved on': fmtDate(g.data.resolved_on), 'Days': g.data.resolved_on ? Math.round((new Date(g.data.resolved_on) - new Date(g.data.date)) / 86400000) : '' }));
      const cats = [...new Set(xs.map((g) => g.data.category))];
      out.charts = [{ title: 'Grievances by field', type: 'bar', labels: cats, datasets: [{ label: 'Tickets', data: cats.map((c) => xs.filter((g) => g.data.category === c).length), color: '#7c3aed' }] }];
      out.kpis = [['Tickets', xs.length], ['Resolved', xs.filter((g) => g.data.resolved_on).length], ['Open', xs.filter((g) => !g.data.resolved_on).length]];
    }
    return out;
  }, [type, from, to, month, dept, emp, people, raw, griev, attOf, st]); // eslint-disable-line react-hooks/exhaustive-deps

  const filt = `${dept ? deptName(dept) : 'All departments'}${emp ? ' · ' + H.empName(emp) : ''} · ${type === 'salary' ? monthLabel(month) : `${fmtDate(from)} – ${fmtDate(to)}`}`;
  const xlsx = () => downloadExcel(`${R.title} ${new Date().toISOString().slice(0, 10)}`, [{ name: R.title.slice(0, 31), rows: R.rows }, ...(R.extra ? [R.extra] : [])]);
  const pdf = () => {
    const imgs = [...(box.current?.querySelectorAll('canvas') || [])].map((c) => `<img src="${c.toDataURL('image/png')}" style="max-height:260px;margin:6px 0"/>`).join('');
    try {
      printHtml(R.title, `<h1>${esc(R.title)}</h1><div class="sub">${esc(st.company)} · ${esc(filt)} · generated ${esc(fmtDate(new Date()))}</div><div class="bar"></div>${R.kpis.length ? `<div class="kpis">${R.kpis.map(([k, v]) => `<div class="kpi"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>` : ''}${imgs}${tableHtml(R.rows)}${R.extra ? `<h2>${esc(R.extra.name)}</h2>${tableHtml(R.extra.rows)}` : ''}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const needsDates = !['salary', 'headcount', 'kra', 'sop'].includes(type);
  return (
    <div className="hr-split">
      <Panel title="📑 Reports" className="hr-side">
        {REPORTS.map(([k, l]) => (
          <button key={k} className={`hr-side-item ${type === k ? 'on' : ''}`} onClick={() => setType(k)}><b>{l}</b></button>
        ))}
      </Panel>
      <div className="hr-stack" style={{ minWidth: 0 }} ref={box}>
        <Panel title={R.title} right={<><button className="btn btn-soft btn-sm" onClick={xlsx}>⬇ Excel</button><button className="btn btn-primary btn-sm" onClick={pdf}>🖨 PDF</button></>}>
          <div className="row hr-filters">
            {needsDates && <><label className="hint">From</label><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 170 }} /><label className="hint">To</label><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 170 }} /></>}
            {type === 'salary' && <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 190 }} />}
            <DeptSelect value={dept} onChange={setDept} style={{ maxWidth: 220 }} />
            {!['att_dept', 'payroll_trend', 'kra', 'sop', 'sessions', 'grievance'].includes(type) && <EmpSelect value={emp} onChange={setEmp} allowAll list={(type === 'headcount' ? emps : active).filter((e) => !dept || e.data.dept_id === dept)} style={{ maxWidth: 300 }} />}
            <div className="row" style={{ gap: 6 }}>
              {[['This month', `${monthKey(now)}-01`, dateKey(now)], ['Last month', `${shiftMonth(monthKey(now), -1)}-01`, dateKey(new Date(now.getFullYear(), now.getMonth(), 0))], ['This year', `${now.getFullYear()}-01-01`, dateKey(now)]].map(([l, a, b]) => needsDates && <button key={l} className="btn btn-ghost btn-sm" onClick={() => { setFrom(a); setTo(b); }}>{l}</button>)}
            </div>
          </div>
          {type === 'grievance' && !griev ? (
            <form className="row" onSubmit={async (e) => { e.preventDefault(); try { const d = await apiFetch('/api/hr/grievance', { body: { op: 'list', pass: gPass } }); setGriev(d.items); } catch (err) { toast(err.message, 'error'); } }}>
              <input className="input" type="password" value={gPass} onChange={(e) => setGPass(e.target.value)} placeholder="HR password" style={{ maxWidth: 240 }} />
              <button className="btn btn-primary">🔓 Open report</button>
            </form>
          ) : (
            <>
              {R.kpis.length > 0 && <div className="hr-rkpis">{R.kpis.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>}
              {R.charts.length > 0 && (
                <div className={R.charts.length > 1 ? 'hr-grid-2' : ''}>
                  {R.charts.map((c, i) => (
                    <div key={i} className="hr-rchart">
                      <b>{c.title}</b>
                      <HRChart type={c.type} labels={c.labels} datasets={c.datasets} stacked={c.stacked} money={c.money} height={260} />
                    </div>
                  ))}
                </div>
              )}
              {R.rows.length === 0 ? (
                <Empty icon="📭" text="No data for these filters." />
              ) : (
                <div className="hr-table-wrap" style={{ maxHeight: 520 }}>
                  <table className="hr-table compact">
                    <thead><tr>{Object.keys(R.rows[0]).map((c) => <th key={c} className={typeof R.rows[0][c] === 'number' ? 'r' : ''}>{c}</th>)}</tr></thead>
                    <tbody>
                      {R.rows.map((r, i) => (
                        <tr key={i}>{Object.entries(r).map(([c, v]) => <td key={c} className={typeof v === 'number' ? 'r' : ''}>{typeof v === 'number' && /pay|gross|ded|pf|esi|pt|tds|advance|ctc|cost/i.test(c) && !/%/.test(c) ? inr(v) : v ?? ''}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="hint">{R.rows.length} rows · {filt}</p>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
