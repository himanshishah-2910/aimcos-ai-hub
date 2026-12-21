'use client';
import { useEffect, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { speak, unlockAudio } from '@/lib/voice';

function Secret({ name, label, secrets, values, set, placeholder }) {
  return (
    <div className="field">
      <label>{label}</label>
      <input
        className="input"
        type="password"
        autoComplete="off"
        value={values[name] || ''}
        onChange={(e) => set(name, e.target.value)}
        placeholder={secrets[name] ? `Saved ${secrets[name]} — type to replace` : placeholder}
      />
    </div>
  );
}

function TestBtn({ what, label = 'Test connection' }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  return (
    <div>
      <button
        className="btn btn-soft"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const d = await apiFetch('/api/settings/test', { body: { what } });
            setMsg(d);
          } catch (e) {
            setMsg({ ok: false, message: e.message });
          }
          setBusy(false);
        }}
      >
        {busy ? <span className="spinner dark" /> : '🔌'} {label}
      </button>
      {msg && <div className={`test-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.message}</div>}
    </div>
  );
}

function VoiceCheck() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const icon = { yes: '✅', warn: '⚠️', no: '❌' };
  return (
    <div style={{ flex: 1, minWidth: 260 }}>
      <button
        className="btn btn-soft"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setRes(null);
          try {
            setRes(await apiFetch('/api/settings/test', { body: { what: 'voice' } }));
          } catch (e) {
            setRes({ ok: false, message: e.message });
          }
          setBusy(false);
        }}
      >
        {busy ? <span className="spinner dark" /> : '🎧'} Check my voice
      </button>
      {res && (
        <div className={`test-msg ${res.ok ? 'ok' : 'bad'}`}>
          <div style={{ marginBottom: res.rows ? 8 : 0 }}>{res.message}</div>
          {res.rows?.map((r) => (
            <div key={r.lang} style={{ display: 'flex', gap: 8, padding: '4px 0', color: '#111827' }}>
              <span>{icon[r.status]}</span>
              <span><b>{r.language}</b> — {r.note}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SettingsPage() {
  const { toast } = useHub();
  const [values, setValues] = useState({});
  const [secrets, setSecrets] = useState({});
  const [saving, setSaving] = useState(false);
  const [login, setLogin] = useState({ oldPassword: '', newUsername: '', newPassword: '' });

  const load = () =>
    apiFetch('/api/settings').then((d) => {
      setValues(d.values);
      setSecrets(d.secrets);
    });
  useEffect(() => {
    load().catch((e) => toast(e.message, 'error'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => setValues((s) => ({ ...s, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/settings', { body: { values } });
      toast('Settings saved ✓', 'ok');
      await load();
    } catch (e) {
      toast(e.message, 'error');
    }
    setSaving(false);
  };

  const changeLogin = async () => {
    try {
      await apiFetch('/api/auth/change', { body: login });
      toast('Login updated ✓', 'ok');
      setLogin({ oldPassword: '', newUsername: '', newPassword: '' });
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const SaveBar = () => (
    <button className="btn btn-primary" onClick={save} disabled={saving}>
      {saving ? <span className="spinner" /> : '💾'} Save
    </button>
  );

  return (
    <>
      <div className="toolbar" style={{ marginTop: 0 }}>
        <div>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800 }}>Settings &amp; API Keys</h1>
          <p style={{ color: 'var(--muted)', margin: '6px 0 0', fontSize: '1.1rem' }}>
            Paste your keys here once. They are stored securely in your database. No environment variables needed.
          </p>
        </div>
        <button className="btn btn-primary btn-lg" onClick={save} disabled={saving}>
          {saving ? <span className="spinner" /> : '💾'} Save all settings
        </button>
      </div>

      <div className="settings-grid">
        {/* OpenAI */}
        <div className="card">
          <div className="set-head">
            <div className="set-icon" style={{ background: 'linear-gradient(135deg,#10a37f,#0ea5e9)' }}>🧠</div>
            <div>
              <h2>AI Brain — OpenAI</h2>
              <p>Used by every system. Required.</p>
            </div>
          </div>
          <ol className="steps">
            <li>Open <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">platform.openai.com/api-keys</a> and log in</li>
            <li>Click <b>Create new secret key</b> → copy it (starts with <b>sk-</b>)</li>
            <li>Add a small balance at <a href="https://platform.openai.com/settings/organization/billing" target="_blank" rel="noreferrer">Billing</a> ($5 is plenty)</li>
          </ol>
          <Secret name="openai_key" label="OpenAI API key" secrets={secrets} values={values} set={set} placeholder="sk-..." />
          <div className="field">
            <label>Model</label>
            <select className="select" value={values.openai_model || 'gpt-4o-mini'} onChange={(e) => set('openai_model', e.target.value)}>
              <option value="gpt-4o-mini">gpt-4o-mini (cheapest, recommended)</option>
              <option value="gpt-4.1-mini">gpt-4.1-mini</option>
              <option value="gpt-4o">gpt-4o (smarter, costlier)</option>
            </select>
          </div>
          <div className="row">
            <SaveBar />
            <TestBtn what="openai" />
          </div>
          <div className="field" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
            <label>🎙️ Minutes of Meeting — who writes the transcript</label>
            <select className="select" value={values.stt_provider || ''} onChange={(e) => set('stt_provider', e.target.value)}>
              <option value="">Automatic (ElevenLabs Scribe if its key is saved, else OpenAI)</option>
              <option value="eleven">ElevenLabs Scribe — recommended, separates speakers, good for Gujarati/Hindi</option>
              <option value="openai">OpenAI transcription</option>
            </select>
            <span className="hint">If one service fails, the other is tried automatically. Minutes waiting on the phone upload by themselves once it works.</span>
          </div>
          <div className="field">
            <label>OpenAI transcription model (only if OpenAI is used)</label>
            <select className="select" value={values.stt_model || 'gpt-4o-mini-transcribe'} onChange={(e) => set('stt_model', e.target.value)}>
              <option value="gpt-4o-mini-transcribe">gpt-4o-mini-transcribe</option>
              <option value="gpt-4o-transcribe">gpt-4o-transcribe (more accurate, ~2× cost)</option>
              <option value="whisper-1">whisper-1 (older)</option>
            </select>
            <span className="hint">“Not enabled” error: platform.openai.com → Settings → Project → Limits → allow the model.</span>
          </div>
          <div className="field">
            <label>Model that writes the MoM</label>
            <select className="select" value={values.mom_model || ''} onChange={(e) => set('mom_model', e.target.value)}>
              <option value="">Same as above (gpt-4o-mini, cheapest)</option>
              <option value="gpt-4.1-mini">gpt-4.1-mini — more accurate MoM (recommended)</option>
              <option value="gpt-4o">gpt-4o — most accurate, costlier</option>
            </select>
          </div>
          <div className="row">
            <SaveBar />
            <TestBtn what="stt" label="🎧 Test transcription" />
          </div>
        </div>

        {/* Gmail */}
        <div className="card">
          <div className="set-head">
            <div className="set-icon" style={{ background: 'linear-gradient(135deg,#ea4335,#fbbc05)' }}>✉️</div>
            <div>
              <h2>Gmail</h2>
              <p>Mail Agent + Lead Scraper send from this account.</p>
            </div>
          </div>
          <ol className="steps">
            <li>Turn on 2-Step Verification: <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noreferrer">myaccount.google.com/signinoptions/twosv</a></li>
            <li>Open <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a></li>
            <li>Name it <b>AIMCOS Hub</b> → Create → copy the 16-letter password</li>
          </ol>
          <div className="field">
            <label>Gmail ID</label>
            <input className="input" value={values.gmail_user || ''} onChange={(e) => set('gmail_user', e.target.value)} placeholder="yourname@gmail.com" />
          </div>
          <Secret name="gmail_pass" label="App Password (16 letters)" secrets={secrets} values={values} set={set} placeholder="abcd efgh ijkl mnop" />
          <div className="grid2">
            <div className="field">
              <label>Sender name</label>
              <input className="input" value={values.sender_name || ''} onChange={(e) => set('sender_name', e.target.value)} placeholder="Himanshi Shah" />
            </div>
            <div className="field">
              <label>Company name</label>
              <input className="input" value={values.company_name || ''} onChange={(e) => set('company_name', e.target.value)} placeholder="AIMCOS" />
            </div>
          </div>
          <div className="field">
            <label>Email signature (optional)</label>
            <textarea className="textarea" style={{ minHeight: 80 }} value={values.signature || ''} onChange={(e) => set('signature', e.target.value)} placeholder={'Regards,\nHimanshi Shah\nAIMCOS | aimcos.in'} />
          </div>
          <div className="row">
            <SaveBar />
            <TestBtn what="gmail" />
          </div>
        </div>

        {/* Voice */}
        <div className="card">
          <div className="set-head">
            <div className="set-icon" style={{ background: 'linear-gradient(135deg,#111827,#7c3aed)' }}>🔊</div>
            <div>
              <h2>Voice — ElevenLabs</h2>
              <p>Every agent speaks only with your ElevenLabs voice. Language is detected automatically.</p>
            </div>
          </div>
          <ol className="steps">
            <li><b>API key</b>: <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">elevenlabs.io → Settings → API Keys</a> → Create key → turn on <b>Text to Speech</b> and <b>Speech to Text</b> → copy. It starts with <b>sk_</b>.</li>
            <li><b>Voice ID</b>: <a href="https://elevenlabs.io/app/voice-lab" target="_blank" rel="noreferrer">My Voices</a> → open your voice → copy its ID (20 letters). This is a different thing from the API key.</li>
            <li>Save → press <b>Check my voice</b>.</li>
          </ol>
          <Secret name="eleven_key" label="ElevenLabs API key (starts with sk_)" secrets={secrets} values={values} set={set} placeholder="sk_..." />
          <div className="field">
            <label>Voice ID — English &amp; Hindi (main voice)</label>
            <input className="input" value={values.eleven_voice_id || ''} onChange={(e) => set('eleven_voice_id', e.target.value)} placeholder="e.g. zmh5xhBvMzqR4ZlXgcgL" />
          </div>
          <div className="field">
            <label>Voice ID — Gujarati (optional)</label>
            <input className="input" value={values.eleven_voice_id_gu || ''} onChange={(e) => set('eleven_voice_id_gu', e.target.value)} placeholder="Leave empty to use the main voice for Gujarati too" />
            <span className="hint">Only needed if the check below says your main voice is not made for Gujarati.</span>
          </div>
          <div className="field">
            <label>Reply speed (English &amp; Hindi)</label>
            <select className="select" value={values.voice_speed || 'fast'} onChange={(e) => set('voice_speed', e.target.value)}>
              <option value="fast">⚡ Fast — answers almost instantly (Flash v2.5, recommended for live demos)</option>
              <option value="quality">🎙 Best quality — slightly slower (Multilingual v2)</option>
            </select>
            <span className="hint">Gujarati always uses Eleven v3. Both keep your voice ID.</span>
          </div>
          <div className="row">
            <SaveBar />
            <VoiceCheck />
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <span className="hint">Hear it:</span>
            {[
              ['English', 'Hello! I am your AIMCOS AI agent. How can I help you today?'],
              ['हिंदी', 'नमस्ते! मैं आपकी AIMCOS AI एजेंट हूँ। मैं आपकी क्या मदद कर सकती हूँ?'],
              ['ગુજરાતી', 'નમસ્તે! હું તમારી AIMCOS AI એજન્ટ છું. હું તમારી શું મદદ કરી શકું?'],
            ].map(([l, t]) => (
              <button key={l} className="btn btn-soft btn-sm" onClick={async () => { unlockAudio(); try { await speak(t); } catch (e) { toast(e.message, 'error'); } }}>▶ {l}</button>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="card">
          <div className="set-head">
            <div className="set-icon" style={{ background: 'linear-gradient(135deg,#ea580c,#eab308)' }}>🔎</div>
            <div>
              <h2>Lead Search</h2>
              <p>Works free without a key. Serper gives the best leads (Google Maps data with phone numbers).</p>
            </div>
          </div>
          <ol className="steps">
            <li><b>Serper (recommended):</b> sign up at <a href="https://serper.dev/signup" target="_blank" rel="noreferrer">serper.dev</a> → free starter credits → copy key from <a href="https://serper.dev/api-keys" target="_blank" rel="noreferrer">API Keys</a></li>
            <li><b>Brave (optional):</b> <a href="https://api-dashboard.search.brave.com/register" target="_blank" rel="noreferrer">api-dashboard.search.brave.com</a> → Subscriptions → API Keys</li>
          </ol>
          <div className="field">
            <label>Default search source</label>
            <select className="select" value={values.search_provider || ''} onChange={(e) => set('search_provider', e.target.value)}>
              <option value="">Auto (Serper → Brave → Free)</option>
              <option value="serper_places">Serper — Google Maps businesses (phones + addresses)</option>
              <option value="serper_web">Serper — Google web results</option>
              <option value="brave">Brave Search</option>
              <option value="free">Free (DuckDuckGo, no key)</option>
            </select>
          </div>
          <Secret name="serper_key" label="Serper API key" secrets={secrets} values={values} set={set} placeholder="paste Serper key" />
          <Secret name="brave_key" label="Brave Search API key" secrets={secrets} values={values} set={set} placeholder="paste Brave key" />
          <div className="row">
            <SaveBar />
            <TestBtn what="serper" label="Test Serper" />
            <TestBtn what="brave" label="Test Brave" />
          </div>
        </div>

        {/* Buffer */}
        <div className="card">
          <div className="set-head">
            <div className="set-icon" style={{ background: 'linear-gradient(135deg,#0f172a,#2563eb)' }}>📣</div>
            <div>
              <h2>Buffer — Auto Posting</h2>
              <p>Posts to every channel connected in your Buffer account (X, LinkedIn, Instagram…).</p>
            </div>
          </div>
          <ol className="steps">
            <li>Log in to Buffer → open <a href="https://publish.buffer.com/settings/api" target="_blank" rel="noreferrer">publish.buffer.com/settings/api</a></li>
            <li>Create an API key → copy it</li>
            <li>Paste below → Save → Test connection. Channels are managed inside Buffer itself.</li>
          </ol>
          <Secret name="buffer_key" label="Buffer API key" secrets={secrets} values={values} set={set} placeholder="paste Buffer API key" />
          <div className="row">
            <SaveBar />
            <TestBtn what="buffer" />
          </div>
        </div>

        {/* Login */}
        <div className="card">
          <div className="set-head">
            <div className="set-icon" style={{ background: 'linear-gradient(135deg,#475569,#0f172a)' }}>🔐</div>
            <div>
              <h2>Hub Login</h2>
              <p>Change the login ID and password of this hub.</p>
            </div>
          </div>
          <div className="field">
            <label>Current password</label>
            <input className="input" type="password" value={login.oldPassword} onChange={(e) => setLogin({ ...login, oldPassword: e.target.value })} />
          </div>
          <div className="grid2">
            <div className="field">
              <label>New login ID (optional)</label>
              <input className="input" value={login.newUsername} onChange={(e) => setLogin({ ...login, newUsername: e.target.value })} placeholder="admin" />
            </div>
            <div className="field">
              <label>New password</label>
              <input className="input" type="password" value={login.newPassword} onChange={(e) => setLogin({ ...login, newPassword: e.target.value })} />
            </div>
          </div>
          <button className="btn btn-primary" onClick={changeLogin} disabled={!login.oldPassword}>
            Update login
          </button>
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Shell title="Settings" icon="⚙" showLang={false}>
      <SettingsPage />
    </Shell>
  );
}
