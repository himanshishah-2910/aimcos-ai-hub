'use client';
import { CODES, autoMark, dateKey, inr, monthKey, monthLabel, salaryOf, shiftMonth } from '@/lib/hrcalc';
import { Avatar, HRChart, Panel, Stat, useHR, fmtDate } from './common';

export default function Overview({ go }) {
  const H = useHR();
  const { active, depts, attOf, settings: st, raw, deptById, empName } = H;
  const now = new Date();
  const today = dateKey(now);
  const m = monthKey(now);
  const rec = attOf(m);
  const codeToday = (e) => rec?.data.marks?.[e.id]?.[now.getDate()] || autoMark(m, now.getDate(), st);
  const tc = { P: 0, HD: 0, A: 0, LV: 0, OFF: 0, NM: 0 };
  active.forEach((e) => {
    const c = codeToday(e);
    if (c === 'P') tc.P++;
    else if (c === 'HD') tc.HD++;
    else if (c === 'A' || c === 'LWP') tc.A++;
    else if (['SL', 'PL', 'EL'].includes(c)) tc.LV++;
    else if (c) tc.OFF++;
    else tc.NM++;
  });
  // last 14 days attendance %
  const days = Array.from({ length: 14 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i));
  const pct = days.map((d) => {
    const mm = monthKey(d);
    const r = attOf(mm);
    let p = 0, w = 0;
    active.forEach((e) => {
      const c = r?.data.marks?.[e.id]?.[d.getDate()] || autoMark(mm, d.getDate(), st);
      if (!c || c === 'WO' || c === 'H') return;
      w++;
      if (c === 'P') p++;
      if (c === 'HD') p += 0.5;
    });
    return w ? Math.round((p / w) * 100) : null;
  });
  const paid = (raw.hr_payroll || []).filter((p) => p.data.status === 'Paid').sort((a, b) => b.data.month.localeCompare(a.data.month));
  const lastPay = paid[0];
  const pendingLeaves = (raw.hr_leave || []).filter((l) => l.data.status === 'Pending');
  const upcoming = (raw.hr_session || []).filter((s) => s.data.date >= today && s.data.status === 'Planned').sort((a, b) => a.data.date.localeCompare(b.data.date)).slice(0, 5);
  const attempts = raw.hr_attempt || [];
  const passRate = attempts.length ? Math.round((attempts.filter((a) => a.data.passed).length / attempts.length) * 100) : 0;
  const mmdd = today.slice(5);
  const thisMonth = String(now.getMonth() + 1).padStart(2, '0');
  const bdays = active.filter((e) => String(e.data.dob || '').slice(5, 7) === thisMonth).sort((a, b) => String(a.data.dob).slice(8).localeCompare(String(b.data.dob).slice(8)));
  const anniv = active.filter((e) => String(e.data.doj || '').slice(5, 7) === thisMonth && String(e.data.doj).slice(0, 4) < String(now.getFullYear()));
  const QUICK = [['attendance', '✅', 'Mark attendance'], ['salary', '💰', 'Run payroll'], ['training', '🎓', 'Training'], ['grievance', '🎫', 'Grievances'], ['masters', '👥', 'Add employee'], ['reports', '📑', 'Reports']];
  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="👥" label="Active employees" value={active.length} sub={`${depts.length} departments`} />
        <Stat icon="✅" label={`Present today · ${fmtDate(today)}`} value={`${tc.P + tc.HD}/${active.length - tc.OFF}`} color="#16a34a" sub={tc.NM ? `${tc.NM} not marked yet` : 'All marked'} />
        <Stat icon="🌴" label="On leave today" value={tc.LV} color="#7c3aed" sub={`${pendingLeaves.length} leave request(s) pending`} />
        <Stat icon="💰" label={lastPay ? `Last payroll · ${monthLabel(lastPay.data.month)}` : 'Monthly payroll'} value={inr(lastPay ? lastPay.data.totals?.net || 0 : active.reduce((a, e) => a + salaryOf(e).gross, 0))} color="#d97706" sub={lastPay ? 'net paid' : 'gross (not run yet)'} />
        <Stat icon="🎓" label="Training pass rate" value={`${passRate}%`} color="#0891b2" sub={`${attempts.length} tests taken`} />
      </div>
      <div className="hr-quick">
        {QUICK.map(([k, i, l]) => <button key={k} onClick={() => go(k)}><span>{i}</span>{l}</button>)}
      </div>
      <div className="hr-grid-3">
        <Panel title="🟢 Today">
          <HRChart type="doughnut" labels={['Present', 'Half day', 'On leave', 'Absent', 'Not marked']} datasets={[{ label: 'People', data: [tc.P, tc.HD, tc.LV, tc.A, tc.NM], colors: [CODES.P.color, CODES.HD.color, CODES.SL.color, CODES.A.color, '#cbd5e1'] }]} height={220} />
        </Panel>
        <Panel title="📈 Attendance % — last 14 days">
          <HRChart type="line" labels={days.map((d) => `${d.getDate()}/${d.getMonth() + 1}`)} datasets={[{ label: 'Attendance %', data: pct, color: '#2563eb' }]} height={220} legend={false} />
        </Panel>
        <Panel title="🏢 Headcount by department">
          <HRChart type="bar" labels={depts.map((d) => d.data.name)} datasets={[{ label: 'People', data: depts.map((d) => active.filter((e) => e.data.dept_id === d.id).length), colors: depts.map((d) => d.data.color || '#2563eb') }]} height={220} legend={false} />
        </Panel>
      </div>
      <div className="hr-grid-3">
        <Panel title="⏳ Leave requests waiting" right={<button className="btn btn-ghost btn-sm" onClick={() => go('attendance')}>Open ›</button>}>
          {pendingLeaves.length === 0 && <div className="hint">Nothing pending ✓</div>}
          {pendingLeaves.slice(0, 5).map((l) => (
            <div key={l.id} className="hr-line"><span>{empName(l.data.emp_id)} · <b style={{ color: CODES[l.data.type]?.color }}>{l.data.type}</b></span><span className="hint">{fmtDate(l.data.from)}</span></div>
          ))}
        </Panel>
        <Panel title="📅 Upcoming trainings" right={<button className="btn btn-ghost btn-sm" onClick={() => go('training')}>Open ›</button>}>
          {upcoming.length === 0 && <div className="hint">No sessions planned.</div>}
          {upcoming.map((s) => <div key={s.id} className="hr-line"><span>{s.data.title}</span><span className="hint">{fmtDate(s.data.date)} {s.data.time}</span></div>)}
        </Panel>
        <Panel title={`🎂 ${monthLabel(m).split(' ')[0]} — birthdays & work anniversaries`}>
          {bdays.length + anniv.length === 0 && <div className="hint">None this month.</div>}
          {bdays.map((e) => <div key={'b' + e.id} className="hr-line"><span className="row" style={{ gap: 8 }}><Avatar name={e.data.name} color={deptById[e.data.dept_id]?.data.color} size={28} />🎂 {e.data.name}</span><span className={`hint ${String(e.data.dob).slice(5) === mmdd ? 'txt-ok' : ''}`}>{fmtDate(`${now.getFullYear()}${String(e.data.dob).slice(4)}`).replace(/ \d{4}$/, '')}</span></div>)}
          {anniv.map((e) => <div key={'a' + e.id} className="hr-line"><span className="row" style={{ gap: 8 }}><Avatar name={e.data.name} color={deptById[e.data.dept_id]?.data.color} size={28} />🏅 {e.data.name}</span><span className="hint">{now.getFullYear() - Number(String(e.data.doj).slice(0, 4))} yrs</span></div>)}
        </Panel>
      </div>
    </div>
  );
}
