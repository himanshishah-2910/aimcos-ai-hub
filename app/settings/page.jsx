'use client';
import { useEffect, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { speak, unlockAudio, lastTtsEngine } from '@/lib/voice';

const ELEVEN_VOICES = [
  ['EXAVITQu4vr4xnSDxMaL', 'Sarah — warm female'],
  ['9BWtsMINqrJLrRacOk9x', 'Aria — expressive female'],
  ['XB0fDUnXU5powFXDhCwa', 'Charlotte — calm female'],
  ['pFZP5JQG7iQjIQuC4Bku', 'Lily — soft female'],
  ['nPczCjzI2devNBz1zQrb', 'Brian — deep male'],
  ['onwK4e9ZLuTAKqWW03F9', 'Daniel — confident male'],
  ['pNInz6obpgDQGcFmaJgB', 'Adam — friendly male'],
];
const OPENAI_VOICES = ['nova', 'shimmer', 'coral', 'sage', 'alloy', 'ash', 'echo', 'onyx', 'fable'];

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
              <p>Used by all 4 systems. Required.</p>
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
              <h2>Voice — talking with feelings</h2>
              <p>How the agents speak. ElevenLabs sounds the most human.</p>
            </div>
          </div>
          <ol className="steps">
            <li>Sign up free at <a href="https://elevenlabs.io/app/sign-up" target="_blank" rel="noreferrer">elevenlabs.io</a></li>
            <li>Open <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">Settings → API Keys</a> → Create key (allow Text to Speech) → copy</li>
            <li>No key? The system automatically uses OpenAI voice, then the free browser voice.</li>
          </ol>
          <div className="field">
            <label>Voice engine</label>
            <select className="select" value={values.tts_provider || ''} onChange={(e) => set('tts_provider', e.target.value)}>
              <option value="">Auto (ElevenLabs → OpenAI → Browser)</option>
              <option value="elevenlabs">ElevenLabs (most human)</option>
              <option value="openai">OpenAI voice (cheap, uses OpenAI key)</option>
              <option value="browser">Browser voice (free)</option>
            </select>
          </div>
          <Secret name="eleven_key" label="ElevenLabs API key" secrets={secrets} values={values} set={set} placeholder="sk_..." />
          <div className="grid2">
            <div className="field">
              <label>ElevenLabs voice</label>
              <select className="select" value={ELEVEN_VOICES.some(([id]) => id === values.eleven_voice_id) ? values.eleven_voice_id : values.eleven_voice_id ? 'custom' : 'EXAVITQu4vr4xnSDxMaL'} onChange={(e) => set('eleven_voice_id', e.target.value === 'custom' ? '' : e.target.value)}>
                {ELEVEN_VOICES.map(([id, n]) => (
                  <option key={id} value={id}>{n}</option>
                ))}
                <option value="custom">Custom voice ID…</option>
              </select>
            </div>
            <div className="field">
              <label>Custom voice ID</label>
              <input className="input" value={values.eleven_voice_id || ''} onChange={(e) => set('eleven_voice_id', e.target.value)} placeholder="paste from Voice Library" />
            </div>
          </div>
          <div className="grid2">
            <div className="field">
              <label>Model (English / Hindi)</label>
              <select className="select" value={values.eleven_model || 'eleven_multilingual_v2'} onChange={(e) => set('eleven_model', e.target.value)}>
                <option value="eleven_multilingual_v2">Multilingual v2 (best quality)</option>
                <option value="eleven_flash_v2_5">Flash v2.5 (fastest, half credits)</option>
                <option value="eleven_v3">Eleven v3 (most expressive)</option>
              </select>
            </div>
            <div className="field">
              <label>Model for Gujarati</label>
              <select className="select" value={values.eleven_model_gu || 'eleven_v3'} onChange={(e) => set('eleven_model_gu', e.target.value)}>
                <option value="eleven_v3">Eleven v3 (supports Gujarati)</option>
                <option value="eleven_multilingual_v2">Multilingual v2</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label>OpenAI voice (backup)</label>
            <select className="select" value={values.openai_voice || 'nova'} onChange={(e) => set('openai_voice', e.target.value)}>
              {OPENAI_VOICES.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div className="row">
            <SaveBar />
            <TestBtn what="eleven" label="Test ElevenLabs" />
            <button
              className="btn btn-soft"
              onClick={async () => {
                unlockAudio();
                await speak('Namaste! I am your AIMCOS AI agent. How can I help you today?', 'en');
                toast(`Voice played using: ${lastTtsEngine}`, 'ok');
              }}
            >
              ▶ Hear EN
            </button>
            <button className="btn btn-soft" onClick={() => { unlockAudio(); speak('નમસ્તે! હું તમારો AIMCOS AI એજન્ટ છું. હું તમારી શું મદદ કરી શકું?', 'gu'); }}>
              ▶ GU
            </button>
            <button className="btn btn-soft" onClick={() => { unlockAudio(); speak('नमस्ते! मैं आपका AIMCOS AI एजेंट हूँ। मैं आपकी क्या मदद कर सकती हूँ?', 'hi'); }}>
              ▶ HI
            </button>
          </div>
          <p className="hint" style={{ marginTop: 10 }}>Save first, then press play to hear the voice.</p>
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
