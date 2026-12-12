'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Shell, { apiFetch, useHub, LangPicker } from '@/components/Shell';
import Orb, { STATUS_TEXT } from '@/components/Orb';
import { useVoiceLoop } from '@/components/useVoiceLoop';
import { Conversation, Composer, fullDate } from '@/components/ui';

const PRESET_ROLES = [
  'Back Office Assistant',
  'Software Engineer',
  'Sales Executive',
  'Accountant',
  'HR Executive',
  'Customer Support Executive',
  'Mechanical Engineer',
  'Digital Marketing Executive',
  'Receptionist',
  'Data Entry Operator',
];
const DEFAULT_PARAMS = ['Communication', 'Subject Knowledge', 'Problem Solving', 'Confidence', 'Attitude'];
const LEVELS = ['Fresher', 'Junior (1-3 yrs)', 'Mid level (3-6 yrs)', 'Senior (6+ yrs)'];

function ScoreRing({ score }) {
  const c = score >= 75 ? '#059669' : score >= 55 ? '#d97706' : '#dc2626';
  return (
    <div className="score-ring" style={{ background: `conic-gradient(${c} ${score * 3.6}deg, #f3f4f6 0deg)` }}>
      <div>
        <div>
          <b style={{ color: c }}>{score}</b>
          <span className="hint">out of 100</span>
        </div>
      </div>
    </div>
  );
}

function Report({ data, onClose }) {
  const { setup, report: r, messages } = data;
  const recColor = { 'Strong Hire': 'chip-ok', Hire: 'chip-ok', Consider: 'chip-warn', 'Not Suitable': 'chip-bad' }[r.recommendation] || 'chip';
  return (
    <div className="card" style={{ animation: 'fadeUp .3s ease' }}>
      <div className="card-title no-print">
        <h2>📋 Interview Report</h2>
        <div className="row">
          <button className="btn btn-soft" onClick={() => window.print()}>🖨 Print / PDF</button>
          {onClose && <button className="btn btn-ghost" onClick={onClose}>✕ Close</button>}
        </div>
      </div>
      <div className="report-head" style={{ marginBottom: 24 }}>
        <ScoreRing score={Math.round(r.overall_score || 0)} />
        <div style={{ flex: 1, minWidth: 260 }}>
          <h2 style={{ fontSize: '1.9rem', fontWeight: 800 }}>{setup.candidate || 'Candidate'}</h2>
          <div style={{ fontSize: '1.15rem', color: 'var(--ink-2)', margin: '4px 0 12px' }}>
            {setup.role} · {setup.level}
          </div>
          <div className="row">
            <span className={`chip ${recColor}`} style={{ fontSize: '1rem', padding: '8px 16px' }}>{r.recommendation}</span>
            {r.knowledge_level && <span className="chip" style={{ fontSize: '1rem', padding: '8px 16px' }}>Knowledge: {r.knowledge_level}</span>}
            {data.created && <span className="hint">{fullDate(data.created)}</span>}
          </div>
        </div>
      </div>
      <p style={{ fontSize: '1.12rem', lineHeight: 1.6, marginTop: 0 }}>{r.summary}</p>
      <div className="section-label" style={{ marginTop: 22 }}>Parameter scores</div>
      {(r.parameters || []).map((p) => (
        <div key={p.name} className="param-row">
          <b>{p.name}</b>
          <div className="bar"><div style={{ width: `${(p.score || 0) * 10}%` }} /></div>
          <b style={{ textAlign: 'right' }}>{p.score}/10</b>
          <div className="pc">{p.comment}</div>
        </div>
      ))}
      <div className="grid2" style={{ marginTop: 18 }}>
        <div className="rcard sent">
          <div className="rcard-head">💪 Strengths</div>
          <ul className="list-clean">{(r.strengths || []).map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
        <div className="rcard" style={{ borderColor: '#fcd34d', background: '#fffbeb' }}>
          <div className="rcard-head">📈 To improve</div>
          <ul className="list-clean">{(r.improvements || []).map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
      </div>
      {r.qa?.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: 22 }}>Question-wise</div>
          {r.qa.map((q, i) => (
            <div key={i} className="q-item" style={{ marginBottom: 10 }}>
              <div className="q-num">{i + 1}</div>
              <div style={{ flex: 1 }}>
                <b>{q.question}</b>
                <div style={{ color: 'var(--ink-2)', marginTop: 4 }}>{q.answer_summary}</div>
              </div>
              <span className="chip">{'★'.repeat(Math.max(0, Math.min(5, q.rating || 0)))}</span>
            </div>
          ))}
        </>
      )}
      {messages?.length > 0 && (
        <details style={{ marginTop: 18 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 800 }}>Full transcript</summary>
          <Conversation messages={messages} agentName="Aria (AI)" youName={setup.candidate || 'Candidate'} style={{ marginTop: 12 }} />
        </details>
      )}
    </div>
  );
}

function Interviewer() {
  const { lang, setLang, toast } = useHub();
  const [setup, setSetup] = useState({
    candidate: '',
    role: PRESET_ROLES[0],
    level: LEVELS[0],
    minutes: 5,
    count: 6,
    parameters: DEFAULT_PARAMS,
    prompt: '',
    questions: [],
  });
  const [newParam, setNewParam] = useState('');
  const [genBusy, setGenBusy] = useState(false);
  const [savedRoles, setSavedRoles] = useState([]);
  const [history, setHistory] = useState([]);
  const [phase, setPhase] = useState('setup'); // setup | live | report
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [reportData, setReportData] = useState(null);
  const [reportBusy, setReportBusy] = useState(false);
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const startRef = useRef(0);

  const loadSaved = useCallback(() => {
    apiFetch('/api/records?kind=role').then((d) => setSavedRoles(d.items)).catch(() => {});
    apiFetch('/api/records?kind=interview').then((d) => setHistory(d.items)).catch(() => {});
  }, []);
  useEffect(loadSaved, [loadSaved]);

  useEffect(() => {
    if (phase !== 'live') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const upd = (k, val) => setSetup((s) => ({ ...s, [k]: val }));

  const pickRole = (name) => {
    const saved = savedRoles.find((r) => r.data.role?.toLowerCase() === name.toLowerCase());
    if (saved) setSetup((s) => ({ ...s, ...saved.data, candidate: s.candidate }));
    else setSetup((s) => ({ ...s, role: name, questions: [] }));
  };

  const generate = async () => {
    setGenBusy(true);
    try {
      const d = await apiFetch('/api/interview/questions', { body: setup });
      upd('questions', d.questions);
      const existing = savedRoles.find((r) => r.data.role?.toLowerCase() === setup.role.toLowerCase());
      const { candidate, ...roleData } = { ...setup, questions: d.questions };
      await apiFetch('/api/records', { body: { kind: 'role', id: existing?.id, data: roleData } });
      loadSaved();
      toast(`Question bank ready — ${d.questions.length} questions saved for "${setup.role}"`, 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setGenBusy(false);
  };

  const handler = useCallback(
    async (text, msgs) => {
      const elapsed = (Date.now() - startRef.current) / 60000;
      const timeUp = elapsed >= (setupRef.current.minutes || 5);
      const d = await apiFetch('/api/interview/turn', {
        body: { setup: setupRef.current, messages: msgs, timeUp, lang },
      });
      return d;
    },
    [lang]
  );

  const makeReport = useCallback(
    async (msgs) => {
      setReportBusy(true);
      setPhase('report');
      try {
        const d = await apiFetch('/api/interview/report', { body: { setup: setupRef.current, messages: msgs } });
        const rec = { setup: setupRef.current, report: d.report, messages: msgs, lang };
        const saved = await apiFetch('/api/records', { body: { kind: 'interview', data: rec } });
        setReportData({ ...rec, created: saved.item?.created_at });
        loadSaved();
        toast('Report generated and saved ✓', 'ok');
      } catch (e) {
        toast(e.message, 'error');
        setPhase('setup');
      }
      setReportBusy(false);
    },
    [loadSaved, toast, lang]
  );

  const msgsRef = useRef([]);
  const v = useVoiceLoop({
    handler,
    lang,
    silenceMs: 2200,
    onError: (m) => toast(m, 'error'),
    onReply: (res) => {
      if (res?.ended) makeReport(msgsRef.current);
    },
  });
  msgsRef.current = v.messages;

  const start = () => {
    if (!setup.questions.length) return toast('First generate the question bank (left side)', 'error');
    v.reset();
    startRef.current = Date.now();
    setStartedAt(Date.now());
    setReportData(null);
    setPhase('live');
    v.start({ agentFirst: true });
  };

  const endNow = () => {
    v.stop();
    if (v.messages.some((m) => m.role === 'user')) makeReport(v.messages);
    else setPhase('setup');
  };

  const elapsed = phase === 'live' ? Math.floor((now - startedAt) / 1000) : 0;
  const total = (setup.minutes || 5) * 60;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');
  const asked = v.messages.filter((m) => m.role === 'assistant').length;

  return (
    <div className="split">
      {/* LEFT: setup */}
      <div className="side-scroll no-print" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="card">
          <div className="card-title"><h2>➕ New Interview</h2></div>
          <div className="field">
            <label>Candidate name</label>
            <input className="input" value={setup.candidate} onChange={(e) => upd('candidate', e.target.value)} placeholder="e.g. Rahul Patel" />
          </div>
          <div className="field">
            <label>Role (choose or type a new one)</label>
            <input className="input" list="roles" value={setup.role} onChange={(e) => upd('role', e.target.value)} onBlur={(e) => pickRole(e.target.value)} />
            <datalist id="roles">
              {[...new Set([...savedRoles.map((r) => r.data.role), ...PRESET_ROLES])].map((r) => <option key={r} value={r} />)}
            </datalist>
            <div className="row" style={{ gap: 8, marginTop: 4 }}>
              {PRESET_ROLES.slice(0, 6).map((r) => (
                <button key={r} className={`chip chip-x ${setup.role === r ? '' : ''}`} style={setup.role === r ? { background: 'var(--c1)', color: '#fff' } : {}} onClick={() => pickRole(r)}>{r}</button>
              ))}
            </div>
          </div>
          <div className="grid2">
            <div className="field">
              <label>Experience</label>
              <select className="select" value={setup.level} onChange={(e) => upd('level', e.target.value)}>
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Duration</label>
              <select className="select" value={setup.minutes} onChange={(e) => upd('minutes', Number(e.target.value))}>
                {[3, 4, 5, 7, 10, 15].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Parameters to judge</label>
            <div className="row" style={{ gap: 8 }}>
              {setup.parameters.map((p) => (
                <button key={p} className="chip chip-x" onClick={() => upd('parameters', setup.parameters.filter((x) => x !== p))}>{p} ✕</button>
              ))}
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <input className="input grow" value={newParam} onChange={(e) => setNewParam(e.target.value)} placeholder="Add parameter, e.g. Excel skills" onKeyDown={(e) => { if (e.key === 'Enter' && newParam.trim()) { upd('parameters', [...setup.parameters, newParam.trim()]); setNewParam(''); } }} />
              <button className="btn btn-soft" onClick={() => { if (newParam.trim()) { upd('parameters', [...setup.parameters, newParam.trim()]); setNewParam(''); } }}>Add</button>
            </div>
          </div>
          <div className="field">
            <label>Your prompt / instructions (optional)</label>
            <textarea className="textarea" value={setup.prompt} onChange={(e) => upd('prompt', e.target.value)} placeholder="e.g. Focus on Tally and GST knowledge. Be friendly. Ask one situation-based question." />
          </div>
          <div className="row">
            <select className="select" style={{ width: 200 }} value={setup.count} onChange={(e) => upd('count', Number(e.target.value))}>
              {[4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n} questions</option>)}
            </select>
            <button className="btn btn-primary grow" onClick={generate} disabled={genBusy || !setup.role}>
              {genBusy ? <span className="spinner" /> : '✨'} {setup.questions.length ? 'Regenerate' : 'Generate'} Question Bank
            </button>
          </div>
        </div>

        {setup.questions.length > 0 && (
          <div className="card">
            <div className="card-title"><h3>📚 Question Bank — {setup.role}</h3><span className="chip">{setup.questions.length}</span></div>
            <div className="q-list">
              {setup.questions.map((q, i) => (
                <div key={i} className="q-item">
                  <div className="q-num">{i + 1}</div>
                  <div style={{ flex: 1 }}>
                    <div className="q-param">{q.parameter}</div>
                    <textarea rows={2} value={q.q} onChange={(e) => upd('questions', setup.questions.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => upd('questions', setup.questions.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-title"><h3>🗂 Saved Reports</h3><span className="chip">{history.length}</span></div>
          {history.length === 0 && <div className="empty">No interviews yet</div>}
          {history.slice(0, 20).map((h) => (
            <div key={h.id} className="history-item" onClick={() => { setReportData({ ...h.data, created: h.created_at }); setPhase('report'); }}>
              <div>
                <b>{h.data.setup?.candidate || 'Candidate'}</b>
                <div className="hint">{h.data.setup?.role} · {fullDate(h.created_at)}</div>
              </div>
              <span className="chip">{Math.round(h.data.report?.overall_score || 0)}/100</span>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT: live stage / report */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {phase === 'report' ? (
          reportBusy || !reportData ? (
            <div className="card empty" style={{ padding: 80 }}>
              <span className="spinner dark" style={{ width: 50, height: 50, borderWidth: 5 }} />
              <h2 style={{ marginTop: 20 }}>Preparing the interview report…</h2>
            </div>
          ) : (
            <>
              <Report data={reportData} onClose={() => setPhase('setup')} />
              <button className="btn btn-primary btn-lg no-print" onClick={() => setPhase('setup')}>➕ Start another interview</button>
            </>
          )
        ) : (
          <>
            <div className="stage big-stage">
              <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
                <span className="chip" style={{ background: 'rgba(255,255,255,.14)', color: '#fff', fontSize: '1rem' }}>
                  🧑‍💼 {setup.role} · {setup.candidate || 'Candidate'}
                </span>
                <LangPicker lang={lang} setLang={setLang} />
              </div>
              <Orb status={v.status} size={250} onClick={v.status === 'speaking' ? v.interrupt : undefined} />
              <div className="stage-status">{phase === 'live' ? STATUS_TEXT[v.status]?.[lang] : 'AI Interviewer “Aria” is ready'}</div>
              {phase === 'live' ? (
                <>
                  <div className="timer">{mm}:{ss}</div>
                  <div className="progress"><div style={{ width: `${Math.min(100, (elapsed / total) * 100)}%` }} /></div>
                  <div className="stage-sub">Question {Math.min(asked, setup.questions.length)} of {setup.questions.length} · {setup.minutes} min interview</div>
                  <div className="stage-controls">
                    {!v.active && v.status !== 'thinking' && v.status !== 'speaking' && (
                      <button className="btn btn-soft btn-lg" onClick={v.resume}>🎙️ Continue</button>
                    )}
                    <button className="btn btn-red btn-lg" onClick={endNow}>■ End & Get Report</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="stage-sub">{setup.questions.length ? `${setup.questions.length} questions ready · ${setup.minutes} minutes` : 'Generate a question bank on the left to begin'}</div>
                  <button className="btn btn-xl btn-green" onClick={start} disabled={!setup.questions.length}>▶ Start AI Interview</button>
                </>
              )}
            </div>
            <div className="card">
              <div className="card-title"><h3>📝 Live Transcript</h3></div>
              {v.messages.length === 0 && !v.interim ? (
                <div className="empty">The interview conversation will appear here live.</div>
              ) : (
                <Conversation messages={v.messages} interim={v.interim} agentName="Aria (AI Interviewer)" youName={setup.candidate || 'Candidate'} style={{ maxHeight: 380 }} />
              )}
              {phase === 'live' && <Composer onSend={v.sendText} disabled={v.status === 'thinking'} placeholder="Candidate can also type an answer…" />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="AI Interviewer" icon="🧑‍💼" color="interview" showLang={false}>
      <Interviewer />
    </Shell>
  );
}
