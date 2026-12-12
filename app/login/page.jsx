'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function Login() {
  const router = useRouter();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Login failed');
      router.replace('/');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-hero">
        <div className="brand" style={{ color: '#fff' }}>
          <span className="brand-mark">AI</span>
          <span style={{ fontWeight: 700, fontSize: '1.4rem' }}>AIMCOS</span>
        </div>
        <h1>
          Live <span>AI Systems</span>
          <br />
          that work for your business
        </h1>
        <p>AI Implementation &amp; Consultancy Services — talking agents, AI interviews, voice calling and lead generation, all in one place.</p>
        <div className="login-pills">
          <span>🎙️ Talking Mail Agent</span>
          <span>🧑‍💼 AI Interviewer</span>
          <span>📞 AI Calling Agent</span>
          <span>🎯 AI Lead Scraper</span>
        </div>
      </div>
      <div className="login-side">
        <form className="login-card theme-violet" onSubmit={submit}>
          <span className="brand-mark" style={{ width: 64, height: 64, fontSize: '1.4rem', borderRadius: 20 }}>
            AI
          </span>
          <h2>Welcome back</h2>
          <p style={{ color: 'var(--muted)', margin: '0 0 26px', fontSize: '1.05rem' }}>Login to open the AIMCOS AI Hub</p>
          <div className="field">
            <label>Login ID</label>
            <input className="input" value={username} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" placeholder="admin" />
          </div>
          <div className="field">
            <label>Password</label>
            <input className="input" type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" placeholder="••••••" />
          </div>
          {err && <div className="test-msg bad" style={{ marginBottom: 16 }}>{err}</div>}
          <button className="btn btn-primary btn-xl btn-block" disabled={busy || !username || !password}>
            {busy ? <span className="spinner" /> : 'Login →'}
          </button>
        </form>
      </div>
    </div>
  );
}
