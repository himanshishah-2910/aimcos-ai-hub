'use client';
import { useMemo, useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import { dateKey, monthKey, monthLabel, shiftMonth, daysIn, pad } from '@/lib/hrcalc';
import { Avatar, DeptSelect, EmpSelect, Empty, Field, HRChart, Modal, Panel, Stat, useHR, downloadExcel, printHtml, esc, fmtDate, tableHtml, COLORS } from './common';

const PASS = 60;

// Which modules an employee should take: same department (and same role if the module has one), or company-wide
function modulesFor(emp, modules) {
  return modules.filter((m) => {
    const d = m.data;
    if (!d.dept_id) return true;
    if (d.dept_id !== emp.data.dept_id) return false;
    return !d.role_id || d.role_id === emp.data.role_id;
  });
}
function bestAttempt(attempts, empId, modId) {
  return attempts.filter((a) => a.data.emp_id === empId && a.data.module_id === modId).sort((a, b) => b.data.pct - a.data.pct)[0];
}

// ---------------- AI: new module ----------------
function NewModule({ onClose, onDone }) {
  const { roles, deptName, save, settings, roleById } = useHR();
  const { toast } = useHub();
  const [f, setF] = useState({ topic: '', dept_id: '', role_id: '', level: 'Basic', mcq: 8, long: 2, context: '' });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!f.topic.trim()) return toast('Type the training topic', 'error');
    setBusy(true);
    try {
      const d = await apiFetch('/api/hr/ai', { body: { op: 'training', topic: f.topic, dept: deptName(f.dept_id), role: roleById[f.role_id]?.data.title, level: f.level, mcq: f.mcq, long: f.long, context: f.context, company: settings.company } });
      const item = await save('hr_training', { ...d, topic: f.topic, dept_id: f.dept_id, role_id: f.role_id, level: f.level, context: f.context, created: new Date().toISOString() });
      toast('Training module ready ✓', 'ok');
      onDone(item);
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  return (
    <Modal
      title="✨ New training with AI"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={go} disabled={busy}>{busy ? <><span className="spinner" /> Writing material, MCQs and questions…</> : '✨ Create training'}</button>
        </>
      }
    >
      <div className="hr-form">
        <Field label="Topic *" span={3}><input className="input" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} placeholder="e.g. Handling customer complaints on phone" /></Field>
        <Field label="Department (empty = whole company)"><DeptSelect value={f.dept_id} onChange={(v) => setF({ ...f, dept_id: v, role_id: '' })} /></Field>
        <Field label="Job role (optional)">
          <select className="select" value={f.role_id} onChange={(e) => setF({ ...f, role_id: e.target.value })}>
            <option value="">All roles</option>
            {roles.filter((r) => !f.dept_id || r.data.dept_id === f.dept_id).map((r) => <option key={r.id} value={r.id}>{r.data.title}</option>)}
          </select>
        </Field>
        <Field label="Level"><select className="select" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option>Basic</option><option>Intermediate</option><option>Advanced</option></select></Field>
        <Field label="MCQ questions"><input className="input" type="number" min={3} max={15} value={f.mcq} onChange={(e) => setF({ ...f, mcq: e.target.value })} /></Field>
        <Field label="Long-answer questions"><input className="input" type="number" min={0} max={5} value={f.long} onChange={(e) => setF({ ...f, long: e.target.value })} /></Field>
        <Field label="Extra instructions (optional)" span={3}><textarea className="textarea" style={{ minHeight: 70 }} value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} placeholder="e.g. Use our CRM (Zoho) in examples, keep it in simple Hinglish" /></Field>
      </div>
    </Modal>
  );
}

// ---------------- module view / edit (HR) ----------------
function ModuleView({ mod, onClose }) {
  const { save, remove, deptName, roleById, settings } = useHR();
  const { toast } = useHub();
  const [ctx, setCtx] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('material');
  const d = mod.data;
  const regen = async () => {
    setBusy(true);
    try {
      const r = await apiFetch('/api/hr/ai', { body: { op: 'training', topic: d.topic || d.title, dept: deptName(d.dept_id), role: roleById[d.role_id]?.data.title, level: d.level, mcq: d.mcq?.length || 8, long: d.long?.length ?? 2, context: [d.context, ctx].filter(Boolean).join('\n'), company: settings.company } });
      await save('hr_training', { ...d, ...r, context: [d.context, ctx].filter(Boolean).join('\n'), updated: new Date().toISOString() }, mod.id);
      toast('Module rewritten ✓', 'ok');
      setCtx('');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  const pdf = () =>
    printHtml(
      d.title,
      `<h1>${esc(d.title)}</h1><div class="sub">${esc(settings.company)} · ${esc(deptName(d.dept_id) === '—' ? 'All departments' : deptName(d.dept_id))} · ${esc(d.level || '')} · ${d.duration_min || 30} min</div><div class="bar"></div>
      <p><b>Objective:</b> ${esc(d.objective || '')}</p>
      ${(d.sections || []).map((s, i) => `<h2>${i + 1}. ${esc(s.heading)}</h2><p style="white-space:pre-wrap">${esc(s.content)}</p>${s.key_points?.length ? `<ul>${s.key_points.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}${s.example ? `<p><b>Example:</b> ${esc(s.example)}</p>` : ''}${s.tip ? `<p><b>Tip:</b> ${esc(s.tip)}</p>` : ''}`).join('')}
      <h2>Key takeaways</h2><ul>${(d.summary || []).map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
      <h2>Test — MCQ</h2>${(d.mcq || []).map((q, i) => `<p><b>${i + 1}. ${esc(q.q)}</b><br/>${q.options.map((o, j) => `${'ABCD'[j]}) ${esc(o)}${j === q.answer ? ' ✓' : ''}`).join('<br/>')}</p>`).join('')}
      <h2>Long-answer questions</h2>${(d.long || []).map((q, i) => `<p><b>${i + 1}. ${esc(q.q)}</b> (${q.marks} marks)<br/><span class="sub">Ideal answer covers: ${esc(q.ideal)}</span></p>`).join('')}`
    );
  return (
    <Modal
      title={d.title}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn-ghost" onClick={async () => { if (confirm('Delete this module?')) { await remove('hr_training', mod.id); onClose(); } }}>🗑 Delete</button>
          <button className="btn btn-soft" onClick={pdf}>🖨 PDF (material + answer key)</button>
        </>
      }
    >
      <div className="row" style={{ gap: 6, marginBottom: 10 }}>
        <span className="chip">{deptName(d.dept_id) === '—' ? 'Whole company' : deptName(d.dept_id)}</span>
        {d.role_id && <span className="chip">{roleById[d.role_id]?.data.title}</span>}
        <span className="chip">{d.level}</span>
        <span className="chip">⏱ {d.duration_min || 30} min</span>
        <span className="chip">{d.mcq?.length || 0} MCQ · {d.long?.length || 0} long</span>
      </div>
      <p><b>Objective:</b> {d.objective}</p>
      <div className="hr-subtabs">
        {[['material', '📖 Material'], ['mcq', '☑ MCQ test'], ['long', '✍ Long answers']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'material' && (d.sections || []).map((s, i) => (
        <div key={i} className="hr-mat">
          <h3>{i + 1}. {s.heading}</h3>
          <p>{s.content}</p>
          {s.key_points?.length > 0 && <ul>{s.key_points.map((k, j) => <li key={j}>{k}</li>)}</ul>}
          {s.example && <div className="hr-ex">💡 <b>Example:</b> {s.example}</div>}
        </div>
      ))}
      {tab === 'mcq' && (d.mcq || []).map((q, i) => (
        <div key={i} className="hr-mat">
          <b>{i + 1}. {q.q}</b>
          <ol type="A">{q.options.map((o, j) => <li key={j} className={j === q.answer ? 'txt-ok' : ''}>{o}{j === q.answer ? ' ✓' : ''}</li>)}</ol>
          {q.explain && <div className="hint">{q.explain}</div>}
        </div>
      ))}
      {tab === 'long' && (d.long || []).map((q, i) => (
        <div key={i} className="hr-mat"><b>{i + 1}. {q.q}</b> <span className="chip">{q.marks} marks</span><div className="hint">Ideal answer covers: {q.ideal}</div></div>
      ))}
      <div className="row" style={{ marginTop: 14 }}>
        <input className="input grow" value={ctx} onChange={(e) => setCtx(e.target.value)} placeholder="Change it with AI, e.g. add more examples for factory workers; make questions harder" />
        <button className="btn btn-primary" onClick={regen} disabled={busy}>{busy ? <span className="spinner" /> : '✨'} Rewrite</button>
      </div>
    </Modal>
  );
}

// ---------------- Learner: read + test + result ----------------
function Learn({ emp, mod, onExit }) {
  const { save, settings, roleById } = useHR();
  const { toast } = useHub();
  const d = mod.data;
  const secs = d.sections || [];
  const [step, setStep] = useState(0); // 0..secs.length-1 reading, secs.length = summary, then test
  const [phase, setPhase] = useState('read'); // read | mcq | long | result
  const [qi, setQi] = useState(0);
  const [ans, setAns] = useState({});
  const [longAns, setLongAns] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const mcq = d.mcq || [];
  const longs = d.long || [];

  const submit = async () => {
    setBusy(true);
    try {
      const correct = mcq.filter((q, i) => ans[i] === q.answer).length;
      const wrong = mcq.filter((q, i) => ans[i] !== q.answer).map((q) => q.q);
      let graded = { long: [], analysis: null };
      if (longs.length || mcq.length) {
        graded = await apiFetch('/api/hr/ai', {
          body: { op: 'grade', title: d.title, emp: emp.data.name, role: roleById[emp.data.role_id]?.data.title || emp.data.designation, mcq_correct: correct, mcq_total: mcq.length, mcq_wrong: wrong, long: longs.map((q, i) => ({ q: q.q, ideal: q.ideal, marks: q.marks, answer: longAns[i] || '' })), company: settings.company },
        });
      }
      const longScore = graded.long.reduce((a, x) => a + x.score, 0);
      const longMax = longs.reduce((a, q) => a + (q.marks || 10), 0);
      const mcqMarks = mcq.length * 2;
      const total = correct * 2 + longScore;
      const max = mcqMarks + longMax;
      const pct = max ? Math.round((total / max) * 100) : 0;
      const data = {
        module_id: mod.id, module_title: d.title, emp_id: emp.id, date: new Date().toISOString(),
        mcq_correct: correct, mcq_total: mcq.length, mcq_answers: ans, long: longs.map((q, i) => ({ q: q.q, answer: longAns[i] || '', score: graded.long[i]?.score || 0, marks: q.marks, feedback: graded.long[i]?.feedback || '' })),
        score: total, max, pct, passed: pct >= PASS, analysis: graded.analysis || null,
      };
      await save('hr_attempt', data);
      setResult(data);
      setPhase('result');
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  const progress = phase === 'read' ? (step / (secs.length + 1)) * 50 : phase === 'mcq' ? 50 + (qi / Math.max(1, mcq.length)) * 35 : phase === 'long' ? 88 : 100;

  return (
    <div className="hr-learn">
      <div className="hr-learn-top">
        <button className="btn btn-ghost btn-sm" onClick={onExit}>← Back</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{d.title}</b>
          <div className="hr-prog"><div style={{ width: `${progress}%` }} /></div>
        </div>
        <span className="chip">{emp.data.name}</span>
      </div>

      {phase === 'read' && step < secs.length && (
        <div className="hr-slide" key={step}>
          <div className="hr-slide-n">Part {step + 1} of {secs.length}</div>
          <h2>{secs[step].heading}</h2>
          <p className="hr-slide-p">{secs[step].content}</p>
          {secs[step].key_points?.length > 0 && (
            <div className="hr-points">
              {secs[step].key_points.map((k, i) => <div key={i} style={{ '--pc': COLORS[i % COLORS.length] }}><span>{i + 1}</span>{k}</div>)}
            </div>
          )}
          <div className="hr-grid-2">
            {secs[step].example && <div className="hr-ex">💡 <b>Example</b><br />{secs[step].example}</div>}
            {secs[step].tip && <div className="hr-tip">⭐ <b>Tip</b><br />{secs[step].tip}</div>}
          </div>
          <div className="hr-slide-nav">
            <button className="btn btn-ghost btn-lg" disabled={step === 0} onClick={() => setStep(step - 1)}>‹ Previous</button>
            <button className="btn btn-primary btn-lg" onClick={() => setStep(step + 1)}>Next ›</button>
          </div>
        </div>
      )}
      {phase === 'read' && step >= secs.length && (
        <div className="hr-slide">
          <div className="hr-slide-n">Summary</div>
          <h2>🎯 Key takeaways</h2>
          <div className="hr-points">{(d.summary || []).map((k, i) => <div key={i} style={{ '--pc': COLORS[i % COLORS.length] }}><span>✓</span>{k}</div>)}</div>
          <div className="hr-test-intro">
            <b>Ready for the test?</b> {mcq.length} multiple-choice questions{longs.length ? ` and ${longs.length} written question${longs.length > 1 ? 's' : ''}` : ''}. Pass mark {PASS}%.
          </div>
          <div className="hr-slide-nav">
            <button className="btn btn-ghost btn-lg" onClick={() => setStep(step - 1)}>‹ Previous</button>
            <button className="btn btn-primary btn-lg" onClick={() => setPhase(mcq.length ? 'mcq' : 'long')}>📝 Start test</button>
          </div>
        </div>
      )}

      {phase === 'mcq' && mcq[qi] && (
        <div className="hr-slide" key={'q' + qi}>
          <div className="hr-slide-n">Question {qi + 1} of {mcq.length}</div>
          <h2>{mcq[qi].q}</h2>
          <div className="hr-opts">
            {mcq[qi].options.map((o, j) => (
              <button key={j} className={ans[qi] === j ? 'on' : ''} onClick={() => setAns({ ...ans, [qi]: j })}>
                <span>{'ABCD'[j]}</span>{o}
              </button>
            ))}
          </div>
          <div className="hr-slide-nav">
            <button className="btn btn-ghost btn-lg" disabled={qi === 0} onClick={() => setQi(qi - 1)}>‹ Previous</button>
            {qi < mcq.length - 1 ? (
              <button className="btn btn-primary btn-lg" disabled={ans[qi] === undefined} onClick={() => setQi(qi + 1)}>Next ›</button>
            ) : (
              <button className="btn btn-primary btn-lg" disabled={ans[qi] === undefined} onClick={() => (longs.length ? setPhase('long') : submit())}>{longs.length ? 'Next: written questions ›' : busy ? <span className="spinner" /> : '✓ Submit test'}</button>
            )}
          </div>
        </div>
      )}

      {phase === 'long' && (
        <div className="hr-slide">
          <div className="hr-slide-n">Written answers</div>
          {longs.map((q, i) => (
            <div key={i} className="field">
              <label style={{ fontSize: '1.05rem' }}>{i + 1}. {q.q} <span className="chip">{q.marks} marks</span></label>
              <textarea className="textarea" style={{ minHeight: 120 }} value={longAns[i] || ''} onChange={(e) => setLongAns({ ...longAns, [i]: e.target.value })} placeholder="Write your answer in your own words…" />
            </div>
          ))}
          <div className="hr-slide-nav">
            {mcq.length > 0 && <button className="btn btn-ghost btn-lg" onClick={() => setPhase('mcq')}>‹ Back to MCQ</button>}
            <button className="btn btn-primary btn-lg" onClick={submit} disabled={busy}>{busy ? <><span className="spinner" /> AI is checking your answers…</> : '✓ Submit test'}</button>
          </div>
        </div>
      )}

      {phase === 'result' && result && <AttemptReport a={{ data: result }} mod={mod} emp={emp} />}
    </div>
  );
}

export function AttemptReport({ a, mod, emp }) {
  const r = a.data;
  const mcq = mod?.data.mcq || [];
  const an = r.analysis || {};
  const col = r.pct >= 80 ? '#16a34a' : r.pct >= PASS ? '#2563eb' : '#dc2626';
  return (
    <div className="hr-result">
      <div className="hr-result-head">
        <div className="hr-ring" style={{ '--p': r.pct, '--rc': col }}><b>{r.pct}%</b><small>{r.score}/{r.max}</small></div>
        <div>
          <h2 style={{ margin: 0 }}>{r.passed ? '🎉 Passed!' : '📚 Not passed yet'}</h2>
          <div className="hint" style={{ fontSize: '1rem' }}>{emp?.data.name} · {r.module_title} · {fmtDate(r.date)}</div>
          <div className="row" style={{ gap: 6, marginTop: 8 }}>
            <span className="chip">MCQ {r.mcq_correct}/{r.mcq_total}</span>
            {r.long?.length > 0 && <span className="chip">Written {r.long.reduce((x, l) => x + l.score, 0)}/{r.long.reduce((x, l) => x + l.marks, 0)}</span>}
            {an.level && <span className={`chip ${r.passed ? 'chip-ok' : 'chip-warn'}`}>{an.level}</span>}
          </div>
        </div>
      </div>
      {r.analysis && (
        <div className="hr-grid-3">
          <div className="hr-an ok"><b>💪 Strengths</b><ul>{(an.strengths || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div className="hr-an bad"><b>🎯 To improve</b><ul>{(an.gaps || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div className="hr-an info"><b>➡ Next step</b><p>{an.recommendation}</p></div>
        </div>
      )}
      {mcq.length > 0 && (
        <details className="hr-details">
          <summary>☑ MCQ review</summary>
          {mcq.map((q, i) => {
            const given = r.mcq_answers?.[i];
            const ok = given === q.answer;
            return (
              <div key={i} className={`hr-rev ${ok ? 'ok' : 'bad'}`}>
                <b>{ok ? '✓' : '✗'} {q.q}</b>
                {!ok && <div>Your answer: {q.options[given] ?? '—'}</div>}
                <div>Correct: <b>{q.options[q.answer]}</b></div>
                {q.explain && <div className="hint">{q.explain}</div>}
              </div>
            );
          })}
        </details>
      )}
      {r.long?.length > 0 && (
        <details className="hr-details" open>
          <summary>✍ Written answers</summary>
          {r.long.map((l, i) => (
            <div key={i} className="hr-rev">
              <b>{l.q}</b> <span className="chip">{l.score}/{l.marks}</span>
              <div className="hint" style={{ whiteSpace: 'pre-wrap' }}>{l.answer || '(blank)'}</div>
              {l.feedback && <div>💬 {l.feedback}</div>}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

function attemptHtml(a, emp, H) {
  const r = a.data;
  const an = r.analysis || {};
  return `<h1>Training test report</h1><div class="sub">${esc(H.settings.company)} · ${esc(r.module_title)}</div><div class="bar"></div>
  <div class="kpis"><div class="kpi"><small>Employee</small><b>${esc(emp?.data.name || '')}</b></div><div class="kpi"><small>Score</small><b>${r.pct}% (${r.score}/${r.max})</b></div><div class="kpi"><small>Result</small><b>${r.passed ? 'Passed' : 'Not passed'}</b></div><div class="kpi"><small>Date</small><b>${esc(fmtDate(r.date))}</b></div></div>
  <h2>Analysis</h2><p><b>Level:</b> ${esc(an.level || '—')}</p><p><b>Strengths:</b> ${esc((an.strengths || []).join('; '))}</p><p><b>To improve:</b> ${esc((an.gaps || []).join('; '))}</p><p><b>Next step:</b> ${esc(an.recommendation || '')}</p>
  <h2>Written answers</h2>${(r.long || []).map((l) => `<p><b>${esc(l.q)}</b> — ${l.score}/${l.marks}<br/>${esc(l.answer)}<br/><i>${esc(l.feedback)}</i></p>`).join('') || '<p>—</p>'}`;
}

// ---------------- Calendar ----------------
function SessionModal({ session, date, onClose }) {
  const { save, remove, raw, active } = useHR();
  const { toast } = useHub();
  const mods = raw.hr_training || [];
  const [f, setF] = useState(session ? { ...session.data } : { module_id: '', date: date || dateKey(), time: '11:00', trainer: '', mode: 'Classroom', venue: '', status: 'Planned', invited: [], attended: [], notes: '' });
  const mod = mods.find((m) => m.id === f.module_id);
  const eligible = mod ? active.filter((e) => modulesFor(e, [mod]).length) : active;
  const toggle = (k, id) => setF((x) => ({ ...x, [k]: x[k].includes(id) ? x[k].filter((y) => y !== id) : [...x[k], id] }));
  return (
    <Modal
      title={session ? 'Training session' : 'Plan a training session'}
      onClose={onClose}
      wide
      footer={
        <>
          {session && <button className="btn btn-ghost" onClick={async () => { await remove('hr_session', session.id); onClose(); }}>🗑 Delete</button>}
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={async () => { if (!f.module_id) return toast('Choose the training module', 'error'); await save('hr_session', { ...f, title: mod?.data.title }, session?.id); toast('Saved ✓', 'ok'); onClose(); }}>💾 Save</button>
        </>
      }
    >
      <div className="hr-form">
        <Field label="Training module *" span={3}>
          <select className="select" value={f.module_id} onChange={(e) => setF({ ...f, module_id: e.target.value, invited: [] })}>
            <option value="">Select…</option>
            {mods.map((m) => <option key={m.id} value={m.id}>{m.data.title}</option>)}
          </select>
        </Field>
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Time"><input className="input" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        <Field label="Mode"><select className="select" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option>Classroom</option><option>Online</option><option>Self-paced (in this system)</option><option>On the job</option></select></Field>
        <Field label="Trainer"><input className="input" value={f.trainer} onChange={(e) => setF({ ...f, trainer: e.target.value })} /></Field>
        <Field label="Venue / link"><input className="input" value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></Field>
        <Field label="Execution status"><select className="select" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option>Planned</option><option>Done</option><option>Postponed</option><option>Cancelled</option></select></Field>
      </div>
      {mod && (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b>Participants — tick Invited and Attended</b>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-soft btn-sm" onClick={() => setF({ ...f, invited: eligible.map((e) => e.id) })}>Invite all eligible ({eligible.length})</button>
              <button className="btn btn-soft btn-sm" onClick={() => setF({ ...f, attended: [...f.invited] })}>All invited attended</button>
            </div>
          </div>
          <div className="hr-part">
            {active.map((e) => (
              <div key={e.id} className={eligible.includes(e) ? '' : 'dim'}>
                <span>{e.data.name}</span>
                <label><input type="checkbox" checked={f.invited.includes(e.id)} onChange={() => toggle('invited', e.id)} /> Invited</label>
                <label><input type="checkbox" checked={f.attended.includes(e.id)} onChange={() => toggle('attended', e.id)} /> Attended</label>
              </div>
            ))}
          </div>
        </>
      )}
      <Field label="Notes"><textarea className="textarea" style={{ minHeight: 60 }} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
    </Modal>
  );
}

function Calendar() {
  const { raw } = useHR();
  const [month, setMonth] = useState(monthKey());
  const [open, setOpen] = useState(null);
  const sessions = raw.hr_session || [];
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const D = daysIn(month);
  const inMonth = sessions.filter((s) => String(s.data.date).startsWith(month));
  const done = inMonth.filter((s) => s.data.status === 'Done').length;
  const invited = inMonth.reduce((a, s) => a + (s.data.invited || []).length, 0);
  const attended = inMonth.reduce((a, s) => a + (s.data.attended || []).length, 0);
  const colorOf = (st) => ({ Planned: '#2563eb', Done: '#16a34a', Postponed: '#d97706', Cancelled: '#94a3b8' }[st] || '#2563eb');
  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="📅" label={`Sessions · ${monthLabel(month)}`} value={inMonth.length} />
        <Stat icon="✅" label="Executed" value={`${done} / ${inMonth.length}`} color="#16a34a" sub={inMonth.length ? `${Math.round((done / inMonth.length) * 100)}% done` : ''} />
        <Stat icon="🙋" label="Attendance" value={invited ? `${Math.round((attended / invited) * 100)}%` : '—'} color="#7c3aed" sub={`${attended} of ${invited} invited`} />
      </div>
      <Panel
        title="📅 Training calendar"
        right={
          <>
            <div className="hr-month">
              <button className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
              <b>{monthLabel(month)}</b>
              <button className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setOpen({ date: `${month}-${pad(Math.min(new Date().getDate(), D))}` })}>➕ Plan session</button>
          </>
        }
      >
        <div className="hr-tcal">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="hd">{d}</div>)}
          {Array.from({ length: first }).map((_, i) => <div key={'b' + i} className="blank" />)}
          {Array.from({ length: D }, (_, i) => {
            const date = `${month}-${pad(i + 1)}`;
            const ss = inMonth.filter((s) => s.data.date === date);
            const isToday = date === dateKey();
            return (
              <div key={i} className={`day ${isToday ? 'today' : ''}`} onDoubleClick={() => setOpen({ date })}>
                <span className="n">{i + 1}</span>
                {ss.map((s) => (
                  <button key={s.id} className="ev" style={{ '--ec': colorOf(s.data.status) }} onClick={() => setOpen({ session: s })}>
                    {s.data.time} {s.data.title}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div className="hr-legend">{['Planned', 'Done', 'Postponed', 'Cancelled'].map((s) => <span key={s}><i style={{ background: colorOf(s) }} /> {s}</span>)} <span className="hint">Double-click a day to plan a session.</span></div>
      </Panel>
      {open && <SessionModal session={open.session} date={open.date} onClose={() => setOpen(null)} />}
    </div>
  );
}

// ---------------- main ----------------
export default function Training() {
  const H = useHR();
  const { raw, active, depts, deptName, roleById, empById } = H;
  const { toast } = useHub();
  const [view, setView] = useState('modules');
  const [newOpen, setNewOpen] = useState(false);
  const [openMod, setOpenMod] = useState(null);
  const [learner, setLearner] = useState('');
  const [learning, setLearning] = useState(null);
  const [fDept, setFDept] = useState('');
  const [showAttempt, setShowAttempt] = useState(null);
  const mods = raw.hr_training || [];
  const attempts = [...(raw.hr_attempt || [])].sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
  const modById = Object.fromEntries(mods.map((m) => [m.id, m]));

  // completion matrix
  const required = active.reduce((a, e) => a + modulesFor(e, mods).length, 0);
  const passedPairs = active.reduce((a, e) => a + modulesFor(e, mods).filter((m) => bestAttempt(attempts, e.id, m.id)?.data.passed).length, 0);
  const avg = attempts.length ? Math.round(attempts.reduce((a, x) => a + x.data.pct, 0) / attempts.length) : 0;
  const deptAvg = depts.map((d) => {
    const xs = attempts.filter((a) => empById[a.data.emp_id]?.data.dept_id === d.id);
    return xs.length ? Math.round(xs.reduce((s, a) => s + a.data.pct, 0) / xs.length) : 0;
  });
  const modDone = mods.map((m) => {
    const need = active.filter((e) => modulesFor(e, [m]).length);
    return need.length ? Math.round((need.filter((e) => bestAttempt(attempts, e.id, m.id)?.data.passed).length / need.length) * 100) : 0;
  });

  const lEmp = learner ? empById[learner] : null;
  if (learning && lEmp) return <Learn emp={lEmp} mod={learning} onExit={() => setLearning(null)} />;

  const exportRecords = () =>
    downloadExcel('Training records', [
      { name: 'Test attempts', rows: attempts.map((a) => ({ Date: fmtDate(a.data.date), Employee: H.empName(a.data.emp_id), Department: deptName(empById[a.data.emp_id]?.data.dept_id), Training: a.data.module_title, 'MCQ': `${a.data.mcq_correct}/${a.data.mcq_total}`, Score: a.data.score, Max: a.data.max, 'Score %': a.data.pct, Result: a.data.passed ? 'Passed' : 'Not passed', Level: a.data.analysis?.level || '' })) },
      { name: 'Completion', rows: active.flatMap((e) => modulesFor(e, mods).map((m) => { const b = bestAttempt(attempts, e.id, m.id); return { Employee: e.data.name, Department: deptName(e.data.dept_id), Training: m.data.title, Status: b ? (b.data.passed ? 'Passed' : 'Attempted') : 'Pending', 'Best %': b?.data.pct ?? '' }; })) },
    ]);

  return (
    <div className="hr-stack">
      <div className="row hr-toolbar">
        <div className="hr-subtabs inline">
          {[['modules', '📚 Training modules'], ['learn', '🎓 Employee corner (take training)'], ['calendar', '📅 Calendar & execution'], ['records', '📊 Records & analysis']].map(([k, l]) => (
            <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
        {view === 'modules' && <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setNewOpen(true)}>✨ New training (AI)</button>}
      </div>

      {view === 'modules' && (
        <>
          <div className="hr-stats">
            <Stat icon="📚" label="Training modules" value={mods.length} />
            <Stat icon="✅" label="Completion (passed / required)" value={required ? `${Math.round((passedPairs / required) * 100)}%` : '—'} color="#16a34a" sub={`${passedPairs} of ${required}`} />
            <Stat icon="📝" label="Tests taken" value={attempts.length} color="#7c3aed" />
            <Stat icon="🎯" label="Average score" value={`${avg}%`} color="#d97706" />
          </div>
          <div className="row"><DeptSelect value={fDept} onChange={setFDept} style={{ maxWidth: 260 }} /></div>
          <div className="hr-mods">
            {mods.filter((m) => !fDept || m.data.dept_id === fDept || !m.data.dept_id).map((m, i) => {
              const need = active.filter((e) => modulesFor(e, [m]).length);
              const passed = need.filter((e) => bestAttempt(attempts, e.id, m.id)?.data.passed).length;
              const dc = H.deptById[m.data.dept_id]?.data.color || '#1e3a8a';
              return (
                <button key={m.id} className="hr-mod" style={{ '--mc': dc }} onClick={() => setOpenMod(m)}>
                  <div className="hr-mod-top"><span className="chip" style={{ background: dc + '1a', color: dc }}>{deptName(m.data.dept_id) === '—' ? 'Whole company' : deptName(m.data.dept_id)}</span><span className="hint">{m.data.level}</span></div>
                  <b>{m.data.title}</b>
                  <p className="hint">{m.data.objective}</p>
                  {m.data.role_id && <div className="hint">Role: {roleById[m.data.role_id]?.data.title}</div>}
                  <div className="hr-mod-foot">
                    <span>📖 {m.data.sections?.length || 0} parts · ☑ {m.data.mcq?.length || 0} · ✍ {m.data.long?.length || 0}</span>
                    <span className="hr-mini-bar"><i style={{ width: `${need.length ? (passed / need.length) * 100 : 0}%` }} /></span>
                    <small>{passed}/{need.length} passed</small>
                  </div>
                </button>
              );
            })}
            <button className="hr-mod new" onClick={() => setNewOpen(true)}><span>✨</span><b>New training</b><p className="hint">Type a topic — AI writes material, MCQs and written questions for the job role.</p></button>
          </div>
        </>
      )}

      {view === 'learn' && (
        <Panel title="🎓 Employee corner" right={<EmpSelect value={learner} onChange={setLearner} placeholder="Select your name" style={{ minWidth: 320 }} />}>
          {!lEmp ? (
            <Empty icon="🎓" text="Employees: select your name to see your trainings, learn and take the test." />
          ) : (
            <>
              <div className="hr-learner">
                <Avatar name={lEmp.data.name} color={H.deptById[lEmp.data.dept_id]?.data.color} size={56} />
                <div>
                  <h3 style={{ margin: 0 }}>Hi {lEmp.data.name.split(' ')[0]} 👋</h3>
                  <div className="hint">{lEmp.data.designation} · {deptName(lEmp.data.dept_id)}</div>
                </div>
              </div>
              <div className="hr-mods">
                {modulesFor(lEmp, mods).map((m) => {
                  const b = bestAttempt(attempts, lEmp.id, m.id);
                  return (
                    <div key={m.id} className={`hr-mod ${b?.data.passed ? 'passed' : ''}`} style={{ '--mc': b?.data.passed ? '#16a34a' : '#2563eb' }}>
                      <div className="hr-mod-top">
                        <span className={`chip ${b ? (b.data.passed ? 'chip-ok' : 'chip-warn') : ''}`}>{b ? (b.data.passed ? `✓ Passed ${b.data.pct}%` : `Tried · ${b.data.pct}%`) : 'Not started'}</span>
                        <span className="hint">⏱ {m.data.duration_min || 30} min</span>
                      </div>
                      <b>{m.data.title}</b>
                      <p className="hint">{m.data.objective}</p>
                      <div className="row" style={{ gap: 8, marginTop: 'auto' }}>
                        <button className="btn btn-primary" onClick={() => setLearning(m)}>{b ? '🔁 Learn & retake' : '▶ Start training'}</button>
                        {b && <button className="btn btn-soft" onClick={() => setShowAttempt(b)}>📊 My result</button>}
                      </div>
                    </div>
                  );
                })}
                {modulesFor(lEmp, mods).length === 0 && <Empty icon="📚" text="No trainings assigned to your department yet." />}
              </div>
            </>
          )}
        </Panel>
      )}

      {view === 'calendar' && <Calendar />}

      {view === 'records' && (
        <>
          <div className="hr-grid-2">
            <Panel title="🏢 Average test score by department"><HRChart type="bar" labels={depts.map((d) => d.data.name)} datasets={[{ label: 'Avg %', data: deptAvg, colors: depts.map((d) => d.data.color || '#2563eb') }]} height={230} legend={false} /></Panel>
            <Panel title="📚 Completion by module (% passed)"><HRChart type="bar" horizontal labels={mods.map((m) => m.data.title.slice(0, 34))} datasets={[{ label: '% passed', data: modDone, color: '#16a34a' }]} height={230} legend={false} /></Panel>
          </div>
          <Panel title="📊 All test attempts" right={<button className="btn btn-soft btn-sm" onClick={exportRecords}>⬇ Excel</button>}>
            {attempts.length === 0 ? (
              <Empty icon="📝" text="No tests taken yet." />
            ) : (
              <div className="hr-table-wrap">
                <table className="hr-table">
                  <thead><tr><th>Date</th><th>Employee</th><th>Training</th><th className="r">MCQ</th><th className="r">Score</th><th>Result</th><th>Level</th><th></th></tr></thead>
                  <tbody>
                    {attempts.map((a) => (
                      <tr key={a.id}>
                        <td>{fmtDate(a.data.date)}</td>
                        <td><b>{H.empName(a.data.emp_id)}</b><div className="hint">{deptName(empById[a.data.emp_id]?.data.dept_id)}</div></td>
                        <td>{a.data.module_title}</td>
                        <td className="r">{a.data.mcq_correct}/{a.data.mcq_total}</td>
                        <td className="r"><b>{a.data.pct}%</b></td>
                        <td><span className={`chip ${a.data.passed ? 'chip-ok' : 'chip-bad'}`}>{a.data.passed ? 'Passed' : 'Not passed'}</span></td>
                        <td>{a.data.analysis?.level || '—'}</td>
                        <td><button className="btn btn-soft btn-sm" onClick={() => setShowAttempt(a)}>📊 Report</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title="🗂 Training status — every employee">
            <div className="hr-table-wrap">
              <table className="hr-table compact">
                <thead><tr><th>Employee</th>{mods.map((m) => <th key={m.id} title={m.data.title}>{m.data.title.slice(0, 18)}…</th>)}</tr></thead>
                <tbody>
                  {active.map((e) => (
                    <tr key={e.id}>
                      <td><b>{e.data.name}</b></td>
                      {mods.map((m) => {
                        if (!modulesFor(e, [m]).length) return <td key={m.id} className="hint">—</td>;
                        const b = bestAttempt(attempts, e.id, m.id);
                        return <td key={m.id}>{b ? <span className={`chip ${b.data.passed ? 'chip-ok' : 'chip-warn'}`}>{b.data.pct}%</span> : <span className="chip">Pending</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {newOpen && <NewModule onClose={() => setNewOpen(false)} onDone={(m) => setOpenMod(m)} />}
      {openMod && <ModuleView mod={mods.find((m) => m.id === openMod.id) || openMod} onClose={() => setOpenMod(null)} />}
      {showAttempt && (
        <Modal
          title="📊 Test analysis report"
          onClose={() => setShowAttempt(null)}
          wide
          footer={<button className="btn btn-primary" onClick={() => { try { printHtml('Training report', attemptHtml(showAttempt, empById[showAttempt.data.emp_id], H)); } catch (e) { toast(e.message, 'error'); } }}>🖨 PDF</button>}
        >
          <AttemptReport a={showAttempt} mod={modById[showAttempt.data.module_id]} emp={empById[showAttempt.data.emp_id]} />
        </Modal>
      )}
    </div>
  );
}
