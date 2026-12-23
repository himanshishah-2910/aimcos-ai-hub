'use client';
import { useMemo, useRef, useState } from 'react';
import { useHub } from '@/components/Shell';
import { CODES, MARK_CODES, LEAVE_TYPES, autoMark, daysIn, dateKey, monthKey, monthLabel, shiftMonth, summarize, leaveBalance, pad } from '@/lib/hrcalc';
import { Avatar, DeptSelect, EmpSelect, Empty, Field, HRChart, Modal, Panel, Stat, useHR, fmtDate, downloadExcel } from './common';

function CodePill({ code, small }) {
  const c = CODES[code];
  if (!c) return <span className="hr-code empty">·</span>;
  return <span className={`hr-code ${small ? 'sm' : ''}`} style={{ background: c.bg, color: c.color }}>{c.short}</span>;
}

export default function Attendance() {
  const H = useHR();
  const { active, depts, deptById, settings: st, save, attOf, att, raw } = H;
  const { toast } = useHub();
  const [month, setMonth] = useState(monthKey());
  const [day, setDay] = useState(dateKey());
  const [dept, setDept] = useState('');
  const [view, setView] = useState('daily');
  const [applyOpen, setApplyOpen] = useState(false);
  const [empView, setEmpView] = useState('');
  const [, force] = useState(0);

  const rec = attOf(month);
  const marks = rec?.data.marks || {};
  const D = daysIn(month);
  const today = new Date();
  const isCur = month === monthKey(today);
  const upTo = isCur ? today.getDate() : D;
  const emps = active.filter((e) => !dept || e.data.dept_id === dept);
  const codeAt = (empId, d) => marks[empId]?.[d] || autoMark(month, d, st);

  const creating = useRef({});
  // make sure the month's attendance record exists (only one is ever created)
  const ensure = async (m) => {
    const r = attOf(m);
    if (r) return r;
    if (!creating.current[m]) creating.current[m] = save('hr_att', { month: m, marks: {} });
    return creating.current[m];
  };
  const timers = useRef({});
  const flush = (r) => {
    clearTimeout(timers.current[r.id]);
    timers.current[r.id] = setTimeout(() => save('hr_att', { month: r.data.month, marks: r.data.marks }, r.id).catch((e) => toast(e.message, 'error')), 400);
  };
  const setMark = async (empId, m, d, code) => {
    const r = await ensure(m);
    const mk = r.data.marks || (r.data.marks = {});
    mk[empId] = mk[empId] || {};
    if (code) mk[empId][d] = code;
    else delete mk[empId][d];
    force((x) => x + 1);
    flush(r);
  };
  const writeMarks = async (m, mk) => {
    const r = await ensure(m);
    r.data.marks = mk;
    force((x) => x + 1);
    await save('hr_att', { month: m, marks: mk }, r.id).catch((e) => toast(e.message, 'error'));
  };

  // ----- daily marking -----
  const dDate = new Date(day);
  const dMonth = monthKey(dDate);
  const dDay = dDate.getDate();
  const dRec = attOf(dMonth);
  const dCode = (empId) => dRec?.data.marks?.[empId]?.[dDay] || autoMark(dMonth, dDay, st);
  const dailyCounts = MARK_CODES.reduce((o, c) => ({ ...o, [c]: 0 }), { none: 0 });
  emps.forEach((e) => {
    const c = dCode(e.id);
    if (c) dailyCounts[c]++;
    else dailyCounts.none++;
  });
  const markAll = async (code) => {
    const r = await ensure(dMonth);
    const mk = JSON.parse(JSON.stringify(r.data.marks || {}));
    emps.forEach((e) => {
      mk[e.id] = mk[e.id] || {};
      if (!mk[e.id][dDay]) mk[e.id][dDay] = code;
    });
    await writeMarks(dMonth, mk);
    toast(`Marked everyone not yet marked as ${CODES[code].label}`, 'ok');
  };

  // ----- month charts -----
  const daily = useMemo(() => {
    const P = [], A = [], L = [];
    for (let d = 1; d <= D; d++) {
      let p = 0, a = 0, l = 0;
      active.forEach((e) => {
        const c = codeAt(e.id, d);
        if (c === 'P') p++;
        else if (c === 'HD') { p += 0.5; a += 0.5; }
        else if (c === 'A' || c === 'LWP') a++;
        else if (c === 'SL' || c === 'PL' || c === 'EL') l++;
      });
      P.push(p); A.push(a); L.push(l);
    }
    return { P, A, L };
  }, [rec, active, month, st]); // eslint-disable-line react-hooks/exhaustive-deps

  const deptPct = depts.map((dp) => {
    let pres = 0, work = 0;
    active.filter((e) => e.data.dept_id === dp.id).forEach((e) => {
      const c = summarize(month, marks[e.id] || {}, st, { upToDay: upTo });
      pres += c.P + c.HD * 0.5;
      work += c.P + c.HD + c.A + c.LWP + c.SL + c.PL + c.EL;
    });
    return work ? Math.round((pres / work) * 100) : 0;
  });
  const monthTotals = active.reduce((acc, e) => {
    const c = summarize(month, marks[e.id] || {}, st, { upToDay: upTo });
    Object.keys(c).forEach((k) => (acc[k] = (acc[k] || 0) + c[k]));
    return acc;
  }, {});

  // ----- leave requests -----
  const leaves = [...(raw.hr_leave || [])].sort((a, b) => String(b.data.from).localeCompare(String(a.data.from)));
  const decide = async (lv, status) => {
    await save('hr_leave', { ...lv.data, status, decided_on: new Date().toISOString() }, lv.id);
    if (status === 'Approved') {
      // write the leave into attendance (skips weekly offs and holidays)
      const start = new Date(lv.data.from);
      const end = new Date(lv.data.to || lv.data.from);
      const byMonth = {};
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const m = monthKey(d);
        const dd = d.getDate();
        if (autoMark(m, dd, st)) continue;
        byMonth[m] = byMonth[m] || JSON.parse(JSON.stringify(attOf(m)?.data.marks || {}));
        byMonth[m][lv.data.emp_id] = byMonth[m][lv.data.emp_id] || {};
        byMonth[m][lv.data.emp_id][dd] = lv.data.half ? 'HD' : lv.data.type;
      }
      for (const [m, mk] of Object.entries(byMonth)) await writeMarks(m, mk);
    }
    toast(`Leave ${status.toLowerCase()} ✓`, 'ok');
  };

  const year = Number(month.slice(0, 4));
  const exportRegister = () => {
    const rows = emps.map((e) => {
      const r = { Code: e.data.code, Name: e.data.name, Department: H.deptName(e.data.dept_id) };
      for (let d = 1; d <= D; d++) r[pad(d)] = codeAt(e.id, d) || '';
      const c = summarize(month, marks[e.id] || {}, st, { upToDay: upTo });
      Object.assign(r, { Present: c.P, Absent: c.A, 'Half day': c.HD, SL: c.SL, PL: c.PL, EL: c.EL, LWP: c.LWP, 'Weekly off': c.WO, Holiday: c.H });
      return r;
    });
    downloadExcel(`Attendance ${monthLabel(month)}`, [{ name: 'Register', rows }]);
  };

  const ev = empView ? H.empById[empView] : null;

  return (
    <div className="hr-stack">
      <div className="row hr-toolbar">
        <div className="hr-month">
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>{monthLabel(month)}</b>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <DeptSelect value={dept} onChange={setDept} style={{ maxWidth: 230 }} />
        <div className="hr-subtabs inline">
          {[['daily', '✅ Mark daily'], ['register', '📅 Monthly register'], ['leave', '🌴 Leave management'], ['employee', '👤 Employee report']].map(([k, l]) => (
            <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
      </div>

      <div className="hr-stats">
        <Stat icon="✅" label={`Present days · ${monthLabel(month)}`} value={monthTotals.P || 0} color="#16a34a" sub={`${monthTotals.HD || 0} half days`} />
        <Stat icon="❌" label="Absent + LWP" value={(monthTotals.A || 0) + (monthTotals.LWP || 0)} color="#dc2626" />
        <Stat icon="🌴" label="Leaves taken (SL/PL/EL)" value={(monthTotals.SL || 0) + (monthTotals.PL || 0) + (monthTotals.EL || 0)} color="#7c3aed" />
        <Stat icon="⏳" label="Pending leave requests" value={leaves.filter((l) => l.data.status === 'Pending').length} color="#d97706" />
      </div>

      <div className="hr-grid-2">
        <Panel title="📈 Daily attendance this month">
          <HRChart
            type="bar"
            stacked
            labels={Array.from({ length: D }, (_, i) => String(i + 1))}
            datasets={[
              { label: 'Present', data: daily.P, color: '#16a34a' },
              { label: 'On leave', data: daily.L, color: '#7c3aed' },
              { label: 'Absent / LWP', data: daily.A, color: '#dc2626' },
            ]}
            height={240}
          />
        </Panel>
        <Panel title="🏢 Attendance % by department">
          <HRChart type="bar" horizontal labels={depts.map((d) => d.data.name)} datasets={[{ label: 'Attendance %', data: deptPct, colors: depts.map((d) => d.data.color || '#2563eb') }]} height={240} legend={false} />
        </Panel>
      </div>

      {view === 'daily' && (
        <Panel
          title="✅ Mark daily attendance"
          right={
            <>
              <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 180 }} />
              <button className="btn btn-green btn-sm" onClick={() => markAll('P')}>Mark rest Present</button>
            </>
          }
        >
          <div className="hr-day-sum">
            <b>{fmtDate(day)}</b>
            {MARK_CODES.filter((c) => dailyCounts[c]).map((c) => (
              <span key={c} className="chip" style={{ background: CODES[c].bg, color: CODES[c].color }}>{CODES[c].label}: {dailyCounts[c]}</span>
            ))}
            {dailyCounts.none > 0 && <span className="chip chip-warn">Not marked: {dailyCounts.none}</span>}
          </div>
          {emps.length === 0 ? (
            <Empty icon="👥" text="No employees." />
          ) : (
            <div className="hr-mark-list">
              {emps.map((e) => {
                const cur = dCode(e.id);
                return (
                  <div key={e.id} className="hr-mark-row">
                    <div className="row" style={{ gap: 10, flexWrap: 'nowrap', minWidth: 230 }}>
                      <Avatar name={e.data.name} color={deptById[e.data.dept_id]?.data.color} size={38} />
                      <div><b>{e.data.name}</b><div className="hint">{e.data.code} · {H.deptName(e.data.dept_id)}</div></div>
                    </div>
                    <div className="hr-mark-btns">
                      {['P', 'A', 'HD', 'SL', 'PL', 'EL', 'LWP'].map((c) => (
                        <button
                          key={c}
                          className={cur === c ? 'on' : ''}
                          style={{ '--mc': CODES[c].color, '--mb': CODES[c].bg }}
                          title={CODES[c].label}
                          onClick={() => setMark(e.id, dMonth, dDay, cur === c ? '' : c)}
                        >
                          {CODES[c].short}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="hr-legend">
            {MARK_CODES.map((c) => (
              <span key={c}><CodePill code={c} small /> {CODES[c].label}</span>
            ))}
          </div>
        </Panel>
      )}

      {view === 'register' && (
        <Panel title={`📅 Attendance register — ${monthLabel(month)}`} right={<button className="btn btn-soft btn-sm" onClick={exportRegister}>⬇ Excel</button>}>
          <p className="hint" style={{ marginTop: -6 }}>Click a cell to change it. Sundays and holidays fill in by themselves.</p>
          <div className="hr-table-wrap">
            <table className="hr-reg">
              <thead>
                <tr>
                  <th className="sticky">Employee</th>
                  {Array.from({ length: D }, (_, i) => {
                    const dt = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, i + 1);
                    return <th key={i} className={dt.getDay() === 0 ? 'sun' : ''}>{i + 1}<small>{'SMTWTFS'[dt.getDay()]}</small></th>;
                  })}
                  <th>P</th><th>A</th><th>Lv</th><th>LWP</th>
                </tr>
              </thead>
              <tbody>
                {emps.map((e) => {
                  const c = summarize(month, marks[e.id] || {}, st, { upToDay: upTo });
                  return (
                    <tr key={e.id}>
                      <td className="sticky"><b>{e.data.name}</b><div className="hint">{e.data.code}</div></td>
                      {Array.from({ length: D }, (_, i) => {
                        const d = i + 1;
                        const code = codeAt(e.id, d);
                        return (
                          <td key={d} className="cell">
                            <select
                              value={marks[e.id]?.[d] || ''}
                              onChange={(ev2) => setMark(e.id, month, d, ev2.target.value)}
                              style={{ background: CODES[code]?.bg || (d <= upTo ? '#fff7ed' : '#fff'), color: CODES[code]?.color || '#94a3b8' }}
                              title={CODES[code]?.label || 'Not marked'}
                            >
                              <option value="">{autoMark(month, d, st) || '·'}</option>
                              {MARK_CODES.map((k) => <option key={k} value={k}>{k}</option>)}
                            </select>
                          </td>
                        );
                      })}
                      <td className="num g">{c.P + c.HD * 0.5}</td>
                      <td className="num r">{c.A}</td>
                      <td className="num v">{c.SL + c.PL + c.EL}</td>
                      <td className="num r">{c.LWP}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {view === 'leave' && (
        <div className="hr-grid-2 wide-left">
          <Panel title="🌴 Leave requests" right={<button className="btn btn-primary btn-sm" onClick={() => setApplyOpen(true)}>➕ Apply leave</button>}>
            {leaves.length === 0 && <Empty icon="🌴" text="No leave requests yet." />}
            {leaves.map((l) => (
              <div key={l.id} className="hr-leave">
                <Avatar name={H.empName(l.data.emp_id)} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{H.empName(l.data.emp_id)}</b> <CodePill code={l.data.half ? 'HD' : l.data.type} small />
                  <div className="hint">
                    {fmtDate(l.data.from)}{l.data.to && l.data.to !== l.data.from ? ` → ${fmtDate(l.data.to)}` : ''} · {l.data.reason || 'No reason given'}
                  </div>
                </div>
                {l.data.status === 'Pending' ? (
                  <div className="row" style={{ gap: 6 }}>
                    <button className="btn btn-green btn-sm" onClick={() => decide(l, 'Approved')}>✓ Approve</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => decide(l, 'Rejected')}>✕ Reject</button>
                  </div>
                ) : (
                  <span className={`chip ${l.data.status === 'Approved' ? 'chip-ok' : 'chip-bad'}`}>{l.data.status}</span>
                )}
              </div>
            ))}
          </Panel>
          <Panel title={`📒 Leave balance ${year}`}>
            <div className="hr-table-wrap">
              <table className="hr-table compact">
                <thead><tr><th>Employee</th>{['SL', 'PL', 'EL'].map((t) => <th key={t} className="r">{t} left</th>)}<th className="r">LWP</th></tr></thead>
                <tbody>
                  {emps.map((e) => {
                    const b = leaveBalance(e, year, att, st);
                    return (
                      <tr key={e.id}>
                        <td><b>{e.data.name}</b></td>
                        {b.slice(0, 3).map((x) => (
                          <td key={x.type} className="r">
                            <span className={x.left <= 1 ? 'txt-bad' : ''}>{x.left}</span><span className="hint">/{x.quota}</span>
                          </td>
                        ))}
                        <td className="r">{b[3].used}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="hint">Yearly quota (change in HR Settings): SL {st.leave_quota.SL} · PL {st.leave_quota.PL} · EL {st.leave_quota.EL}</p>
          </Panel>
        </div>
      )}

      {view === 'employee' && (
        <Panel title="👤 Employee attendance report" right={<EmpSelect value={empView} onChange={setEmpView} style={{ minWidth: 300 }} />}>
          {!ev ? (
            <Empty icon="👤" text="Choose an employee to see the month calendar and yearly summary." />
          ) : (
            <EmpReport emp={ev} month={month} />
          )}
        </Panel>
      )}

      {applyOpen && <ApplyLeave onClose={() => setApplyOpen(false)} />}
    </div>
  );
}

function EmpReport({ emp, month }) {
  const { attOf, settings: st, att } = useHR();
  const marks = attOf(month)?.data.marks?.[emp.id] || {};
  const D = daysIn(month);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const now = new Date();
  const upTo = month === monthKey(now) ? now.getDate() : D;
  const c = summarize(month, marks, st, { upToDay: upTo });
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`);
  const yearly = months.map((mm) => summarize(mm, attOf(mm)?.data.marks?.[emp.id] || {}, st, { upToDay: mm === monthKey(now) ? now.getDate() : daysIn(mm) }));
  const bal = leaveBalance(emp, y, att, st);
  return (
    <div className="hr-grid-2">
      <div>
        <div className="hr-cal">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="hd">{d}</div>)}
          {Array.from({ length: first }).map((_, i) => <div key={'b' + i} />)}
          {Array.from({ length: D }, (_, i) => {
            const code = marks[i + 1] || autoMark(month, i + 1, st);
            const k = CODES[code];
            return (
              <div key={i} className="day" style={{ background: k?.bg || '#f8fafc', color: k?.color || '#94a3b8' }}>
                <span>{i + 1}</span>
                <b>{k?.short || ''}</b>
              </div>
            );
          })}
        </div>
        <div className="hr-legend" style={{ marginTop: 10 }}>
          {['P', 'A', 'HD', 'SL', 'PL', 'EL', 'LWP'].map((k) => <span key={k}><CodePill code={k} small /> {c[k]}</span>)}
          {c.unmarked > 0 && <span className="chip chip-warn">{c.unmarked} not marked</span>}
        </div>
      </div>
      <div>
        <HRChart
          type="bar"
          stacked
          labels={months.map((mm) => monthLabel(mm).slice(0, 3))}
          datasets={[
            { label: 'Present', data: yearly.map((x) => x.P + x.HD * 0.5), color: '#16a34a' },
            { label: 'Leave', data: yearly.map((x) => x.SL + x.PL + x.EL), color: '#7c3aed' },
            { label: 'Absent/LWP', data: yearly.map((x) => x.A + x.LWP + x.HD * 0.5), color: '#dc2626' },
          ]}
          height={220}
        />
        <div className="hr-bal">
          {bal.map((b) => (
            <div key={b.type}>
              <small>{CODES[b.type].label}</small>
              <b>{b.left ?? b.used}</b>
              <span className="hint">{b.quota != null ? `left of ${b.quota}` : 'days this year'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ApplyLeave({ onClose }) {
  const { save } = useHR();
  const { toast } = useHub();
  const [f, setF] = useState({ emp_id: '', type: 'PL', from: dateKey(), to: dateKey(), half: false, reason: '' });
  return (
    <Modal
      title="Apply leave"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              if (!f.emp_id) return toast('Select the employee', 'error');
              if (f.to < f.from) return toast('“To” date is before “From” date', 'error');
              await save('hr_leave', { ...f, to: f.half ? f.from : f.to, status: 'Pending', applied_on: new Date().toISOString() });
              toast('Leave request added — approve it in the list', 'ok');
              onClose();
            }}
          >
            Submit request
          </button>
        </>
      }
    >
      <div className="hr-form">
        <Field label="Employee" span={3}><EmpSelect value={f.emp_id} onChange={(v) => setF({ ...f, emp_id: v })} /></Field>
        <Field label="Leave type">
          <select className="select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {LEAVE_TYPES.map((t) => <option key={t} value={t}>{CODES[t].label}</option>)}
          </select>
        </Field>
        <Field label="From"><input className="input" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label="To"><input className="input" type="date" value={f.half ? f.from : f.to} disabled={f.half} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <label className="hr-check" style={{ gridColumn: 'span 3' }}><input type="checkbox" checked={f.half} onChange={(e) => setF({ ...f, half: e.target.checked })} /> Half day</label>
        <Field label="Reason" span={3}><textarea className="textarea" style={{ minHeight: 70 }} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
