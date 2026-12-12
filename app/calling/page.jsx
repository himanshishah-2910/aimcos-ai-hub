'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Shell, { apiFetch, useHub, LangPicker } from '@/components/Shell';
import Orb, { STATUS_TEXT } from '@/components/Orb';
import { useVoiceLoop } from '@/components/useVoiceLoop';
import { Conversation, Composer, fullDate } from '@/components/ui';

const ROLE_PRESETS = {
  'Receptionist / Front Desk': 'Greet callers, understand why they are calling, answer basic questions about the company, and take a message with name, phone number and purpose.',
  'Sales Caller (Outbound)': 'You are calling a business owner who showed interest. Introduce the company briefly, find out their need, explain the main benefit in one line, and try to book a 15-minute demo call. Handle objections politely.',
  'Appointment Booking': 'Help the caller book an appointment. Ask for their name, preferred date and time, and reason for the visit. Confirm the details back to them.',
  'Customer Support': 'Help existing customers with their questions or complaints. Be empathetic, ask for their order or account details, and explain the next steps clearly.',
  'Hospital Help Desk': 'Help patients with OPD timings, doctor availability, departments and appointment booking. Never give medical advice; for emergencies ask them to come to emergency or call 108.',
  'Real Estate Enquiry': 'Answer property enquiries: location, configuration (1/2/3 BHK), budget, and possession. Qualify the lead by budget and timeline and offer a site visit.',
};

const EMPTY = {
  name: 'Riya',
  company: 'AIMCOS',
  role: 'Receptionist / Front Desk',
  goal: '',
  greeting: 'Hello! Thank you for calling AIMCOS. This is Riya. How may I help you today?',
  greetingLang: 'en',
  prompt: ROLE_PRESETS['Receptionist / Front Desk'],
  website: 'https://aimcos.in',
  knowledge: '',
};

function CallingAgent() {
  const { lang, setLang, toast } = useHub();
  const [agent, setAgent] = useState(EMPTY);
  const [agentId, setAgentId] = useState(null);
  const [saved, setSaved] = useState([]);
  const [webBusy, setWebBusy] = useState(false);
  const [inCall, setInCall] = useState(false);
  const [callStart, setCallStart] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [summary, setSummary] = useState(null);
  const [sumBusy, setSumBusy] = useState(false);
  const agentRef = useRef(agent);
  agentRef.current = agent;

  const load = useCallback(() => apiFetch('/api/records?kind=agent').then((d) => setSaved(d.items)).catch(() => {}), []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!inCall) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [inCall]);

  const upd = (k, v) => setAgent((a) => ({ ...a, [k]: v }));

  const handler = useCallback(
    async (text, msgs) => apiFetch('/api/calling/turn', { body: { agent: agentRef.current, messages: msgs, lang } }),
    [lang]
  );
  const msgsRef = useRef([]);
  const v = useVoiceLoop({
    handler,
    lang,
    silenceMs: 1400,
    onError: (m) => toast(m, 'error'),
    onReply: (res) => {
      if (res?.ended) {
        setInCall(false);
        summarize(msgsRef.current); // eslint-disable-line no-use-before-define
      }
    },
  });
  msgsRef.current = v.messages;

  const fetchSite = async () => {
    setWebBusy(true);
    try {
      const d = await apiFetch('/api/calling/website', { body: { url: agent.website } });
      upd('knowledge', d.knowledge);
      toast(`Learned ${d.pages} page(s) from the website ✓`, 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setWebBusy(false);
  };

  const save = async () => {
    try {
      const d = await apiFetch('/api/records', { body: { kind: 'agent', id: agentId, data: agent } });
      setAgentId(d.item.id);
      load();
      toast('Agent saved ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const startCall = () => {
    setSummary(null);
    v.reset();
    setCallStart(Date.now());
    setInCall(true);
    v.start({ agentFirst: true });
  };

  const summarize = async (msgs) => {
    if (!msgs?.some((m) => m.role === 'user')) return;
    setSumBusy(true);
    try {
      const d = await apiFetch('/api/calling/summary', { body: { agent: agentRef.current, messages: msgs } });
      setSummary(d.summary);
      apiFetch('/api/records', { body: { kind: 'call', data: { agent: agentRef.current.name, company: agentRef.current.company, messages: msgs, summary: d.summary } } }).catch(() => {});
    } catch (e) {
      toast(e.message, 'error');
    }
    setSumBusy(false);
  };

  const endCall = () => {
    v.stop();
    setInCall(false);
    summarize(v.messages);
  };

  const secs = inCall ? Math.floor((now - callStart) / 1000) : 0;
  const timer = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div className="split">
      {/* LEFT: agent builder */}
      <div className="side-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="card">
          <div className="card-title">
            <h2>🛠 Build Your Agent</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => { setAgent(EMPTY); setAgentId(null); }}>New</button>
          </div>
          <div className="grid2">
            <div className="field">
              <label>Agent name</label>
              <input className="input" value={agent.name} onChange={(e) => upd('name', e.target.value)} />
            </div>
            <div className="field">
              <label>Company</label>
              <input className="input" value={agent.company} onChange={(e) => upd('company', e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>Agent role</label>
            <select className="select" value={agent.role} onChange={(e) => { upd('role', e.target.value); if (ROLE_PRESETS[e.target.value]) upd('prompt', ROLE_PRESETS[e.target.value]); }}>
              {Object.keys(ROLE_PRESETS).map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Detailed prompt — how the agent should behave</label>
            <textarea className="textarea" style={{ minHeight: 140 }} value={agent.prompt} onChange={(e) => upd('prompt', e.target.value)} />
          </div>
          <div className="field">
            <label>Call goal (optional)</label>
            <input className="input" value={agent.goal} onChange={(e) => upd('goal', e.target.value)} placeholder="e.g. Book a free AI audit meeting" />
          </div>
          <div className="field">
            <label>First message (greeting)</label>
            <textarea className="textarea" style={{ minHeight: 80 }} value={agent.greeting} onChange={(e) => upd('greeting', e.target.value)} />
            <span className="hint">Written in English? It is spoken as-is in English calls; for Hindi/Gujarati calls the AI greets in that language.</span>
          </div>
          <div className="field">
            <label>Website — the agent learns from it</label>
            <div className="row">
              <input className="input grow" value={agent.website} onChange={(e) => upd('website', e.target.value)} placeholder="https://company.com" />
              <button className="btn btn-soft" onClick={fetchSite} disabled={webBusy || !agent.website}>
                {webBusy ? <span className="spinner dark" /> : '🌐'} Learn
              </button>
            </div>
          </div>
          <div className="field">
            <label>Knowledge base (prices, timings, FAQs, services)</label>
            <textarea className="textarea" style={{ minHeight: 150 }} value={agent.knowledge} onChange={(e) => upd('knowledge', e.target.value)} placeholder="Paste details here, or press Learn to read the website." />
            <span className="hint">{agent.knowledge.length} characters</span>
          </div>
          <button className="btn btn-primary btn-block btn-lg" onClick={save}>💾 Save Agent</button>
        </div>

        <div className="card">
          <div className="card-title"><h3>🤖 Saved Agents</h3><span className="chip">{saved.length}</span></div>
          {saved.length === 0 && <div className="empty">No agents saved yet</div>}
          {saved.map((s) => (
            <div key={s.id} className="history-item" onClick={() => { setAgent({ ...EMPTY, ...s.data }); setAgentId(s.id); }}>
              <div>
                <b>{s.data.name} — {s.data.company}</b>
                <div className="hint">{s.data.role} · {fullDate(s.updated_at || s.created_at)}</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={async (e) => { e.stopPropagation(); await apiFetch(`/api/records?id=${s.id}`, { method: 'DELETE' }); load(); }}>🗑</button>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT: phone test call */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(360px, 420px) 1fr', gap: 20, alignItems: 'start' }} className="call-area">
        <div className="phone">
          <div className="phone-screen">
            <LangPicker lang={lang} setLang={(l) => !inCall && setLang(l)} />
            <div className="phone-sub" style={{ marginTop: 8 }}>{inCall ? '● Live test call' : 'Test call'}</div>
            <Orb status={inCall ? v.status : 'idle'} size={210} onClick={v.status === 'speaking' ? v.interrupt : undefined} />
            <div className="phone-name">{agent.name}</div>
            <div className="phone-sub">{agent.role} · {agent.company}</div>
            <div className="timer" style={{ fontSize: '2rem' }}>{inCall ? timer : '00:00'}</div>
            <div className="phone-sub" style={{ minHeight: 24 }}>{inCall ? (v.interim ? `“${v.interim}”` : STATUS_TEXT[v.status]?.[lang]) : 'Press the green button to call'}</div>
            <div className="call-btns">
              {!inCall ? (
                <button className="call-btn go" onClick={startCall} title="Start test call">📞</button>
              ) : (
                <>
                  {!v.active && v.status !== 'thinking' && v.status !== 'speaking' && (
                    <button className="call-btn mute" onClick={v.resume} title="Continue listening">🎙️</button>
                  )}
                  <button className="call-btn end" onClick={endCall} title="End call">✆</button>
                </>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-title"><h3>📝 Live Call Transcript</h3>{inCall && <span className="chip chip-bad" style={{ animation: 'pulse 1.4s infinite' }}>● LIVE</span>}</div>
            {v.messages.length === 0 && !v.interim ? (
              <div className="empty">Start a test call — the conversation will appear here word by word.</div>
            ) : (
              <Conversation messages={v.messages} interim={v.interim} agentName={`${agent.name} (AI Agent)`} youName="Caller" style={{ maxHeight: 420 }} />
            )}
            {inCall && <Composer onSend={v.sendText} disabled={v.status === 'thinking'} placeholder="Caller can also type…" />}
          </div>
          {(sumBusy || summary) && (
            <div className="card">
              <div className="card-title"><h3>📊 AI Call Summary</h3></div>
              {sumBusy ? (
                <div className="empty"><span className="spinner dark" /> Analysing the call…</div>
              ) : (
                <>
                  <div className="row" style={{ marginBottom: 14 }}>
                    <span className="chip" style={{ fontSize: '1rem' }}>{summary.outcome}</span>
                    <span className={`chip ${summary.sentiment === 'Positive' ? 'chip-ok' : summary.sentiment === 'Negative' ? 'chip-bad' : 'chip-warn'}`} style={{ fontSize: '1rem' }}>{summary.sentiment}</span>
                    {summary.agent_score && <span className="chip" style={{ fontSize: '1rem' }}>Agent score {summary.agent_score}/10</span>}
                  </div>
                  <p style={{ fontSize: '1.1rem', lineHeight: 1.6, marginTop: 0 }}>{summary.summary}</p>
                  {summary.caller_need && <p><b>Caller need:</b> {summary.caller_need}</p>}
                  {summary.captured_details && Object.values(summary.captured_details).some(Boolean) && (
                    <div className="kv" style={{ marginBottom: 12 }}>
                      {Object.entries(summary.captured_details).filter(([, v2]) => v2).map(([k, v2]) => (
                        <span key={k} style={{ display: 'contents' }}><b>{k}</b><span>{v2}</span></span>
                      ))}
                    </div>
                  )}
                  {summary.next_steps?.length > 0 && (<><div className="section-label">Next steps</div><ul className="list-clean">{summary.next_steps.map((s, i) => <li key={i}>{s}</li>)}</ul></>)}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <style>{`@media (max-width:1500px){.call-area{grid-template-columns:1fr !important}}`}</style>
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="AI Calling Agent" icon="📞" color="calling" showLang={false}>
      <CallingAgent />
    </Shell>
  );
}
