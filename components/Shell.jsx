'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { LANGS } from '@/lib/voice';

export async function apiFetch(url, opts = {}) {
  const r = await fetch(url, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && typeof window !== 'undefined' && !url.includes('/api/auth/login')) {
    window.location.href = '/login';
  }
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}

const Ctx = createContext({ lang: 'en', setLang() {}, toast() {}, ready: {} });
export const useHub = () => useContext(Ctx);

export function LangPicker({ lang, setLang }) {
  return (
    <div className="lang-picker" role="group" aria-label="Language">
      {Object.entries(LANGS).map(([k, v]) => (
        <button key={k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>
          {v.label}
        </button>
      ))}
    </div>
  );
}

export default function Shell({ title, icon, color = 'violet', children, wide = true, showLang = true }) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState({});
  const [lang, setLangState] = useState('en');
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    try {
      const l = localStorage.getItem('ah_lang');
      if (l && LANGS[l]) setLangState(l);
    } catch {}
    apiFetch('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        setReady(d.ready || {});
      })
      .catch(() => router.replace('/login'));
  }, [router]);

  const setLang = (l) => {
    setLangState(l);
    try {
      localStorage.setItem('ah_lang', l);
    } catch {}
  };

  const toast = useCallback((text, type = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 7000 : 4000);
  }, []);

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.replace('/login');
  };

  return (
    <Ctx.Provider value={{ lang, setLang, toast, ready, user }}>
      <div className={`app theme-${color}`}>
        <header className="topbar">
          <div className="topbar-left">
            <Link href="/" className="brand">
              <span className="brand-mark">AI</span>
              <span className="brand-text">
                AIMCOS <b>AI Hub</b>
              </span>
            </Link>
            {title && (
              <>
                <span className="crumb-sep">›</span>
                <span className="page-title">
                  {icon && <span className="page-icon">{icon}</span>}
                  {title}
                </span>
              </>
            )}
          </div>
          <div className="topbar-right">
            {showLang && <LangPicker lang={lang} setLang={setLang} />}
            {title && (
              <Link href="/" className="btn btn-ghost">
                ⌂ All Systems
              </Link>
            )}
            <Link href="/settings" className="btn btn-ghost">
              ⚙ Settings
            </Link>
            <button className="btn btn-ghost" onClick={logout} title={user ? `Logged in as ${user}` : ''}>
              ⏻ Logout
            </button>
          </div>
        </header>
        <main className={wide ? 'main wide' : 'main'}>{user ? children : <div className="loading-screen">Loading…</div>}</main>
        <div className="toasts">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>
              {t.text}
            </div>
          ))}
        </div>
      </div>
    </Ctx.Provider>
  );
}
