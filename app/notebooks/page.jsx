'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { PALETTE } from '@/components/nb/ChartBox';

const EMOJI = ['📘', '📊', '🧠', '📕', '🗂️', '📈', '📚', '🧾', '💡', '🧪'];

function NotebooksHome() {
  const { toast } = useHub();
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([apiFetch('/api/records?kind=notebook'), apiFetch('/api/notebooks', { body: { op: 'counts' } })]);
      setItems(r.items);
      setCounts(c.counts);
    } catch (e) {
      toast(e.message, 'error');
    }
    setLoading(false);
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      const n = items.length;
      const d = await apiFetch('/api/records', { body: { kind: 'notebook', data: { name: 'Untitled notebook', emoji: EMOJI[n % EMOJI.length], color: PALETTE[n % PALETTE.length] } } });
      window.location.href = `/notebooks/${d.item.id}`;
    } catch (e) {
      toast(e.message, 'error');
      setBusy(false);
    }
  };

  const remove = async (nb) => {
    if (!window.confirm(`Delete "${nb.data.name}" with all its sources and outputs?`)) return;
    await apiFetch(`/api/records?id=${nb.id}`, { method: 'DELETE' }).catch((e) => toast(e.message, 'error'));
    load();
  };

  return (
    <>
      <div className="toolbar" style={{ marginTop: 0 }}>
        <div>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800 }}>🧠 AI Notebooks</h1>
          <p style={{ color: 'var(--muted)', margin: '6px 0 0', fontSize: '1.1rem' }}>Upload Excel, PDF, Word or photos — then chat with them, or turn them into dashboards, reports, mind maps and slides.</p>
        </div>
      </div>
      {loading ? (
        <div className="empty"><span className="spinner dark" /></div>
      ) : (
        <div className="nb-cards">
          <button className="nb-card new" onClick={create} disabled={busy}>
            <div className="plus">{busy ? <span className="spinner dark" /> : '+'}</div>
            <b>Create new notebook</b>
          </button>
          {items.map((nb, i) => {
            const c = counts[nb.id] || { sources: 0 };
            const color = nb.data.color || PALETTE[i % PALETTE.length];
            return (
              <Link key={nb.id} href={`/notebooks/${nb.id}`} className="nb-card" style={{ '--nc': color, animationDelay: `${i * 40}ms` }}>
                <div className="nb-emoji">{nb.data.emoji || '📘'}</div>
                <h3>{nb.data.name || 'Untitled notebook'}</h3>
                {nb.data.overview?.summary && <p>{nb.data.overview.summary}</p>}
                <div className="nb-meta">
                  <span>{c.sources} source{c.sources === 1 ? '' : 's'}</span>
                  <span>{new Date(nb.updated_at || nb.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <button className="btn btn-ghost btn-sm" onClick={(e) => { e.preventDefault(); remove(nb); }} title="Delete">🗑</button>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Shell title="AI Notebooks" icon="🧠" color="notebooks" showLang={false} wide={false}>
      <NotebooksHome />
    </Shell>
  );
}
