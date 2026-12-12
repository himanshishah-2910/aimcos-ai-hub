'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';

function EventsHome() {
  const { toast } = useHub();
  const [events, setEvents] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', date: '', venue: '', description: '' });
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [e, c] = await Promise.all([apiFetch('/api/records?kind=event'), apiFetch('/api/events', { body: { op: 'counts' } })]);
      setEvents(e.items);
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
    if (!form.name.trim()) return toast('Enter the event name', 'error');
    setSaving(true);
    try {
      const d = await apiFetch('/api/records', { body: { kind: 'event', data: { ...form, name: form.name.trim() } } });
      toast('Event created ✓', 'ok');
      window.location.href = `/events/${d.item.id}`;
    } catch (e) {
      toast(e.message, 'error');
      setSaving(false);
    }
  };

  const remove = async (ev) => {
    if (!window.confirm(`Delete "${ev.data.name}" and all its registrations?`)) return;
    await apiFetch(`/api/records?id=${ev.id}`, { method: 'DELETE' }).catch((e) => toast(e.message, 'error'));
    load();
  };

  return (
    <>
      <div className="toolbar" style={{ marginTop: 0 }}>
        <div>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800 }}>🎟️ Event Management</h1>
          <p style={{ color: 'var(--muted)', margin: '6px 0 0', fontSize: '1.1rem' }}>Upload registrations, mark attendance at the door, and send thank-you and follow-up mails.</p>
        </div>
        <button className="btn btn-primary btn-lg" onClick={() => setShowNew((v) => !v)}>➕ New Event</button>
      </div>

      {showNew && (
        <div className="card" style={{ marginBottom: 24, animation: 'fadeUp .25s ease' }}>
          <div className="card-title"><h2>➕ Register a new event</h2></div>
          <div className="grid2">
            <div className="field">
              <label>Event name *</label>
              <input className="input" style={{ fontSize: '1.2rem' }} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. AI Business Workshop — Vadodara" autoFocus />
            </div>
            <div className="field">
              <label>Date &amp; time</label>
              <input className="input" type="datetime-local" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
          </div>
          <div className="grid2">
            <div className="field">
              <label>Venue</label>
              <input className="input" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="e.g. Hotel Surya Palace, Vadodara" />
            </div>
            <div className="field">
              <label>Short description (used by AI for mails)</label>
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. 1-day hands-on AI workshop for business owners" />
            </div>
          </div>
          <button className="btn btn-primary btn-lg" onClick={create} disabled={saving}>{saving ? <span className="spinner" /> : '✓'} Create event</button>
        </div>
      )}

      {loading ? (
        <div className="empty"><span className="spinner dark" /> Loading…</div>
      ) : events.length === 0 ? (
        <div className="card empty" style={{ padding: 60 }}>
          <div style={{ fontSize: '4rem' }}>🎟️</div>
          <h2 style={{ color: 'var(--ink)' }}>No events yet</h2>
          <p style={{ fontSize: '1.1rem' }}>Press <b>➕ New Event</b> to start.</p>
        </div>
      ) : (
        <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))' }}>
          {events.map((ev, i) => {
            const c = counts[ev.id] || { total: 0, attended: 0 };
            const pct = c.total ? Math.round((c.attended / c.total) * 100) : 0;
            return (
              <div key={ev.id} className="card" style={{ animation: `fadeUp .35s ease ${i * 50}ms both`, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>{ev.data.name}</h2>
                  <div className="hint" style={{ fontSize: '1rem', marginTop: 4 }}>
                    {ev.data.date ? new Date(ev.data.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date not set'}
                    {ev.data.venue ? ` · ${ev.data.venue}` : ''}
                  </div>
                </div>
                <div className="stat-grid">
                  <div className="stat"><div className="n">{c.total}</div><div className="l">Registered</div></div>
                  <div className="stat"><div className="n" style={{ color: 'var(--ok)' }}>{c.attended}</div><div className="l">Attended · {pct}%</div></div>
                </div>
                <div className="row">
                  <Link href={`/events/${ev.id}`} className="btn btn-primary grow">Open →</Link>
                  <Link href={`/events/${ev.id}?tab=attendance`} className="btn btn-green">✅ Attendance</Link>
                  <button className="btn btn-ghost" onClick={() => remove(ev)} title="Delete event">🗑</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Shell title="Event Management" icon="🎟️" color="events" showLang={false} wide={false}>
      <EventsHome />
    </Shell>
  );
}
