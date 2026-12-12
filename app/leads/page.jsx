'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { fullDate } from '@/components/ui';

const PROVIDERS = [
  ['', 'Auto (best available)'],
  ['serper_places', 'Google Maps businesses (Serper)'],
  ['serper_web', 'Google web (Serper)'],
  ['brave', 'Brave Search'],
  ['free', 'Free search (no key)'],
];

function fill(t, lead) {
  return String(t || '')
    .replace(/\{\{\s*company\s*\}\}/gi, lead.name || 'Team')
    .replace(/\{\{\s*website\s*\}\}/gi, lead.website || '');
}

function DraftsModal({ leads, keyword, onClose }) {
  const { toast } = useHub();
  const targets = leads.filter((l) => l.emails?.length);
  const blank = { name: '', subject: '', body: '' };
  const [drafts, setDrafts] = useState([]);
  const [cur, setCur] = useState(blank);
  const [curId, setCurId] = useState(null);
  const [offer, setOffer] = useState('AI automation for your business — AI calling agents, WhatsApp bots and lead generation that save time and grow sales');
  const [mailLang, setMailLang] = useState('en');
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({});
  const [sending, setSending] = useState(false);

  const load = useCallback(() => apiFetch('/api/records?kind=mail_template').then((d) => setDrafts(d.items)).catch(() => {}), []);
  useEffect(() => {
    load();
  }, [load]);

  const upd = (k, v) => setCur((c) => ({ ...c, [k]: v }));

  const aiWrite = async () => {
    setAiBusy(true);
    try {
      const d = await apiFetch('/api/leads/draft', { body: { offer, keyword, lang: mailLang } });
      setCur((c) => ({ ...c, subject: d.subject, body: d.body, name: c.name || offer.slice(0, 40) }));
    } catch (e) {
      toast(e.message, 'error');
    }
    setAiBusy(false);
  };

  const save = async () => {
    setSaving(true);
    try {
      const d = await apiFetch('/api/records', { body: { kind: 'mail_template', id: curId, data: { ...cur, name: cur.name || cur.subject || 'Untitled draft' } } });
      setCurId(d.item.id);
      load();
      toast('Draft saved ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setSaving(false);
  };

  const remove = async (id) => {
    await apiFetch(`/api/records?id=${id}`, { method: 'DELETE' }).catch(() => {});
    if (id === curId) {
      setCur(blank);
      setCurId(null);
    }
    load();
  };

  const sendAll = async () => {
    setSending(true);
    let ok = 0;
    for (const l of targets) {
      if (status[l.id] === 'sent') continue;
      setStatus((s) => ({ ...s, [l.id]: 'sending' }));
      try {
        await apiFetch('/api/mail/send', {
          body: { to: l.emails[0], subject: fill(cur.subject, l), body: fill(cur.body, l), source: 'lead-scraper', lead: l.name },
        });
        ok++;
        setStatus((s) => ({ ...s, [l.id]: 'sent' }));
      } catch (e) {
        setStatus((s) => ({ ...s, [l.id]: 'error: ' + e.message }));
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
    setSending(false);
    toast(`${ok} email(s) sent ✓ — also visible in the Mail Agent's Sent tab`, 'ok');
  };

  const preview = targets[0] || { name: 'Sample Company Pvt Ltd', emails: ['info@samplecompany.com'] };

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && !sending && onClose()}>
      <div className="modal theme-leads" style={{ maxWidth: 1280 }}>
        <div className="card-title">
          <h2 style={{ fontSize: '1.7rem' }}>✍️ Email Drafts</h2>
          <button className="btn btn-ghost" onClick={onClose} disabled={sending}>✕ Close</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr 1fr', gap: 22 }} className="drafts-grid">
          {/* saved drafts */}
          <div>
            <button className="btn btn-primary btn-block" onClick={() => { setCur(blank); setCurId(null); setStatus({}); }}>➕ New draft</button>
            <div className="section-label" style={{ marginTop: 18 }}>Saved drafts</div>
            {drafts.length === 0 && <div className="hint">No saved drafts yet</div>}
            {drafts.map((d) => (
              <div key={d.id} className="history-item" style={curId === d.id ? { borderColor: 'var(--c1)', background: 'var(--soft)' } : {}} onClick={() => { setCur({ ...blank, ...d.data }); setCurId(d.id); setStatus({}); }}>
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.data.name}</b>
                  <div className="hint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.data.subject}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); remove(d.id); }}>🗑</button>
              </div>
            ))}
          </div>

          {/* editor */}
          <div>
            <div className="field">
              <label>Draft name</label>
              <input className="input" value={cur.name} onChange={(e) => upd('name', e.target.value)} placeholder="e.g. AI Audit offer — manufacturers" />
            </div>
            <div className="field">
              <label>✨ Let AI write it — what do you offer?</label>
              <textarea className="textarea" style={{ minHeight: 70 }} value={offer} onChange={(e) => setOffer(e.target.value)} />
              <div className="row">
                <select className="select" style={{ width: 160 }} value={mailLang} onChange={(e) => setMailLang(e.target.value)}>
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="gu">Gujarati</option>
                </select>
                <button className="btn btn-primary grow" onClick={aiWrite} disabled={aiBusy || !offer}>
                  {aiBusy ? <span className="spinner" /> : '✨'} AI Write Draft
                </button>
              </div>
            </div>
            <div className="field">
              <label>Subject</label>
              <input className="input" value={cur.subject} onChange={(e) => upd('subject', e.target.value)} placeholder="Subject line" />
            </div>
            <div className="field">
              <label>Message — {'{{company}}'} becomes each company’s name</label>
              <textarea className="textarea" style={{ minHeight: 260 }} value={cur.body} onChange={(e) => upd('body', e.target.value)} placeholder="Dear {{company}} Team, ..." />
            </div>
            <button className="btn btn-soft btn-block btn-lg" onClick={save} disabled={saving || (!cur.subject && !cur.body)}>
              {saving ? <span className="spinner dark" /> : '💾'} {curId ? 'Update draft' : 'Save draft'}
            </button>
          </div>

          {/* preview + send */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="section-label" style={{ margin: 0 }}>Preview — how the email will look</div>
            <div style={{ border: '2px solid var(--line)', borderRadius: 18, overflow: 'hidden', background: '#fff' }}>
              <div style={{ background: '#f9fafb', padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
                <div className="hint">To: {preview.name} &lt;{preview.emails[0]}&gt;</div>
                <div style={{ fontWeight: 800, fontSize: '1.15rem', marginTop: 4 }}>{fill(cur.subject, preview) || <span className="hint">(subject)</span>}</div>
              </div>
              <pre style={{ padding: 18, margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '1rem', lineHeight: 1.6, minHeight: 260, maxHeight: 380, overflowY: 'auto' }}>
                {fill(cur.body, preview) || 'Write or generate a draft to see the preview here.'}
              </pre>
            </div>
            {targets.length > 0 ? (
              <>
                {leads.length > targets.length && <div className="test-msg bad">{leads.length - targets.length} selected lead(s) have no email and will be skipped.</div>}
                <button className="btn btn-green btn-xl btn-block" onClick={sendAll} disabled={sending || !cur.subject || !cur.body}>
                  {sending ? <span className="spinner" /> : '✈'} Send to {targets.length} selected lead{targets.length !== 1 ? 's' : ''}
                </button>
              </>
            ) : (
              <div className="test-msg" style={{ background: '#fff7ed', color: '#9a3412' }}>
                To send: close this, tick leads with an email in the table, then press <b>✉️ Send Mail to Leads</b>. Your saved draft will be here.
              </div>
            )}
            {Object.keys(status).length > 0 && (
              <div className="send-status">
                {targets.map((l) => (
                  <div key={l.id} className="send-row">
                    <span>{l.name} — {l.emails[0]}</span>
                    <span style={{ color: status[l.id] === 'sent' ? 'var(--ok)' : status[l.id]?.startsWith('error') ? 'var(--bad)' : 'var(--muted)' }}>
                      {status[l.id] === 'sent' ? '✓ Sent' : status[l.id] === 'sending' ? 'Sending…' : status[l.id] || 'Waiting'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <style>{`@media (max-width:1100px){.drafts-grid{grid-template-columns:1fr !important}}`}</style>
      </div>
    </div>
  );
}

function LeadScraper() {
  const { toast } = useHub();
  const [form, setForm] = useState({ keyword: '', location: 'Vadodara', count: 10, provider: '', smart: true });
  const [plan, setPlan] = useState(null);
  const [leads, setLeads] = useState([]);
  const [picked, setPicked] = useState(new Set());
  const [phase, setPhase] = useState('idle'); // idle | searching | enriching | done
  const [progress, setProgress] = useState(0);
  const [source, setSource] = useState('');
  const [saved, setSaved] = useState([]);
  const [searchId, setSearchId] = useState(null);
  const [showMail, setShowMail] = useState(false);
  const [onlyEmail, setOnlyEmail] = useState(false);

  const loadSaved = useCallback(() => apiFetch('/api/records?kind=lead_search').then((d) => setSaved(d.items)).catch(() => {}), []);
  useEffect(() => {
    loadSaved();
  }, [loadSaved]);

  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const saveSearch = async (list, id = searchId, f = form, src = source) => {
    const d = await apiFetch('/api/records', {
      body: { kind: 'lead_search', id, data: { ...f, provider: src, leads: list, count: list.length } },
    });
    setSearchId(d.item.id);
    loadSaved();
  };

  const run = async () => {
    if (!form.keyword.trim()) return toast('Enter a keyword or company name', 'error');
    setPhase('searching');
    setLeads([]);
    setPicked(new Set());
    setProgress(0);
    setSearchId(null);
    let list = [];
    let used = '';
    try {
      setPlan(null);
      const d = await apiFetch('/api/leads/search', { body: form });
      if (d.smart) setPlan({ intent: d.intent, queries: d.queries, aiCount: d.aiCount });
      list = d.leads;
      used = d.provider;
      setSource(d.provider);
      setLeads(list);
      if (!list.length) {
        setPhase('done');
        return toast('No results — try different keywords', 'error');
      }
    } catch (e) {
      setPhase('idle');
      return toast(e.message, 'error');
    }
    setPhase('enriching');
    const out = [...list];
    let done = 0;
    const queue = out.map((l, i) => ({ l, i })).filter(({ l }) => l.website);
    const noSite = out.length - queue.length;
    done = noSite;
    setProgress(Math.round((done / out.length) * 100));
    const worker = async () => {
      while (queue.length) {
        const { l, i } = queue.shift();
        try {
          const e = await apiFetch('/api/leads/enrich', { body: { url: l.website } });
          out[i] = {
            ...l,
            emails: e.emails || [],
            phone: l.phone || e.phones?.[0] || '',
            phones: e.phones || [],
            socials: e.socials || {},
            snippet: l.snippet || e.description || '',
          };
        } catch {}
        done++;
        setProgress(Math.round((done / out.length) * 100));
        setLeads([...out]);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setLeads([...out]);
    setPhase('done');
    const withEmail = out.filter((x) => x.emails?.length).length;
    toast(`${out.length} leads found · ${withEmail} with email ✓ (auto-saved)`, 'ok');
    saveSearch(out, null, form, used).catch(() => {});
  };

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = (picked.size ? leads.filter((l) => picked.has(l.id)) : leads).map((l, i) => ({
      '#': i + 1,
      Company: l.name,
      Email: (l.emails || []).join(', '),
      Phone: [l.phone, ...(l.phones || [])].filter((v, j, a) => v && a.indexOf(v) === j).join(', '),
      Website: l.website,
      Address: l.address,
      Rating: l.rating,
      Category: l.category,
      About: l.snippet,
      LinkedIn: l.socials?.linkedin || '',
      Facebook: l.socials?.facebook || '',
      Instagram: l.socials?.instagram || '',
      Source: l.source,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 4 }, { wch: 34 }, { wch: 34 }, { wch: 22 }, { wch: 34 }, { wch: 40 }, { wch: 12 }, { wch: 20 }, { wch: 60 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Leads');
    const name = `Leads ${form.keyword} ${form.location}`.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, ' ');
    XLSX.writeFile(wb, `${name}.xlsx`);
  };

  const removeLeads = (ids) => {
    const next = leads.filter((l) => !ids.has(l.id));
    setLeads(next);
    setPicked((p) => new Set([...p].filter((id) => !ids.has(id))));
    if (searchId) saveSearch(next).catch(() => {});
  };

  const newSearch = () => {
    setLeads([]);
    setPicked(new Set());
    setSearchId(null);
    setSource('');
    setPlan(null);
    setPhase('idle');
    setForm((f) => ({ ...f, keyword: '' }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggle = (id) =>
    setPicked((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const shown = onlyEmail ? leads.filter((l) => l.emails?.length) : leads;
  const allPicked = shown.length > 0 && shown.every((l) => picked.has(l.id));
  const withEmail = leads.filter((l) => l.emails?.length).length;
  const busy = phase === 'searching' || phase === 'enriching';

  return (
    <>
      <div className="card" style={{ marginBottom: 22 }}>
        <div className="card-title">
          <h2 style={{ fontSize: '1.6rem' }}>🎯 Scrape leads from the internet</h2>
          <div className="row">
            <button className="btn btn-soft btn-lg" onClick={() => setShowMail(true)}>✍️ Email Drafts</button>
            {(leads.length > 0 || phase === 'done') && (
              <button className="btn btn-ghost btn-lg" onClick={newSearch} disabled={busy}>🆕 New Search</button>
            )}
          </div>
        </div>
        <div className="tabs" style={{ maxWidth: 640, marginBottom: 16 }}>
          <button className={form.smart ? 'on' : ''} onClick={() => upd('smart', true)}>🤖 Smart AI Search (type like ChatGPT)</button>
          <button className={!form.smart ? 'on' : ''} onClick={() => upd('smart', false)}>🔎 Keyword Search</button>
        </div>
        {form.smart && (
          <div className="field">
            <label>Ask in your own words — AI lists the companies it knows, then Google search confirms them and finds more</label>
            <textarea
              className="textarea"
              style={{ fontSize: '1.2rem', minHeight: 90 }}
              value={form.keyword}
              onChange={(e) => upd('keyword', e.target.value)}
              placeholder="e.g. List of companies listed on the stock market in Vadodara  ·  Pharma companies in Gujarat that export to Africa  ·  વડોદરાની કેમિકલ કંપનીઓ"
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !busy && (e.preventDefault(), run())}
            />
          </div>
        )}
        <div className="lead-search" style={form.smart ? { gridTemplateColumns: '1.3fr 1fr 1.3fr auto' } : {}}>
          {!form.smart && (
            <div className="field" style={{ margin: 0 }}>
              <label>Keyword / business type / company name</label>
              <input className="input" style={{ fontSize: '1.15rem', padding: 16 }} value={form.keyword} onChange={(e) => upd('keyword', e.target.value)} placeholder="e.g. CNC machine manufacturers" onKeyDown={(e) => e.key === 'Enter' && !busy && run()} />
            </div>
          )}
          <div className="field" style={{ margin: 0 }}>
            <label>Location{form.smart ? ' (optional)' : ''}</label>
            <input className="input" style={{ fontSize: '1.15rem', padding: 16 }} value={form.location} onChange={(e) => upd('location', e.target.value)} placeholder="City / area" />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>How many leads: <b style={{ color: 'var(--c1)' }}>{form.count}</b></label>
            <input type="range" min="5" max="50" step="5" value={form.count} onChange={(e) => upd('count', Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--c1)', height: 34 }} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Source</label>
            <select className="select" style={{ padding: 16 }} value={form.provider} onChange={(e) => upd('provider', e.target.value)}>
              {PROVIDERS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          </div>
          <button className="btn btn-primary btn-xl" onClick={run} disabled={busy}>
            {busy ? <span className="spinner" /> : '🔍'} Find Leads
          </button>
        </div>
        {busy && (
          <div style={{ marginTop: 20 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8, fontWeight: 700 }}>
              <span>{phase === 'searching' ? (form.smart ? '🤖 AI is listing companies, then verifying each on Google…' : '🔎 Searching the internet…') : `🌐 Visiting websites to find emails & phones… ${leads.filter((l) => l.emails?.length).length} emails found`}</span>
              <span>{phase === 'enriching' ? `${progress}%` : ''}</span>
            </div>
            <div className="big-progress"><div style={{ width: phase === 'searching' ? '12%' : `${progress}%` }} /></div>
          </div>
        )}
      </div>

      {leads.length > 0 && (
        <>
          {plan && (
            <div className="rcard" style={{ marginTop: 20, background: '#f5f3ff', borderColor: '#ddd6fe' }}>
              <div className="rcard-head">🤖 AI understood: <span style={{ fontWeight: 700 }}>{plan.intent}</span></div>
              <div className="hint" style={{ fontSize: '0.95rem' }}>
                {plan.aiCount} companies from AI knowledge (checked on Google) · more found with:{' '}
                {(plan.queries || []).slice(0, 2).map((q) => <span key={q} className="chip" style={{ marginRight: 6 }}>{q}</span>)}
              </div>
              <div className="hint" style={{ marginTop: 6 }}>AI-listed companies can be outdated — the 🤖 AI tag shows which ones came from AI knowledge.</div>
            </div>
          )}
          <div className="toolbar">
            <div className="row">
              <span className="chip" style={{ fontSize: '1.05rem', padding: '9px 16px' }}>{leads.length} leads</span>
              <span className="chip chip-ok" style={{ fontSize: '1.05rem', padding: '9px 16px' }}>✉ {withEmail} with email</span>
              <span className="chip" style={{ fontSize: '1.05rem', padding: '9px 16px' }}>☑ {picked.size} selected</span>
              <label className="row" style={{ gap: 8, fontWeight: 700, cursor: 'pointer' }}>
                <input type="checkbox" className="ck" checked={onlyEmail} onChange={(e) => setOnlyEmail(e.target.checked)} /> Only with email
              </label>
            </div>
            <div className="row">
              <button className="btn btn-ghost" onClick={() => setPicked(allPicked ? new Set() : new Set(shown.map((l) => l.id)))}>{allPicked ? 'Unselect all' : 'Select all'}</button>
              <button className="btn btn-soft" onClick={() => saveSearch(leads).then(() => toast('Search saved ✓', 'ok')).catch((e) => toast(e.message, 'error'))}>💾 Save</button>
              <button className="btn btn-ghost" disabled={!picked.size || busy} onClick={() => removeLeads(new Set(picked))}>🗑 Remove{picked.size ? ` (${picked.size})` : ''}</button>
              <button className="btn btn-soft" onClick={exportExcel}>⬇ Excel{picked.size ? ` (${picked.size})` : ''}</button>
              <button className="btn btn-green btn-lg" disabled={!picked.size} onClick={() => setShowMail(true)}>✉️ Send Mail to Leads</button>
            </div>
          </div>
          <div className="table-wrap card" style={{ padding: 0 }}>
            <table className="leads">
              <thead>
                <tr>
                  <th style={{ width: 50 }}><input type="checkbox" className="ck" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((l) => l.id)))} /></th>
                  <th>Company</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Address / Info</th>
                  <th style={{ width: 60 }}></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.id} className={picked.has(l.id) ? 'picked' : ''} onClick={() => toggle(l.id)} style={{ cursor: 'pointer' }}>
                    <td><input type="checkbox" className="ck" checked={picked.has(l.id)} onChange={() => toggle(l.id)} onClick={(e) => e.stopPropagation()} /></td>
                    <td style={{ minWidth: 240 }}>
                      <div className="lead-name">{l.name}</div>
                      {l.website && <a className="lead-sub" href={l.website} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: 'var(--c1)', fontWeight: 700 }}>{l.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 40)} ↗</a>}
                      <div className="row" style={{ gap: 6, marginTop: 6 }}>
                        {l.ai && <span className="chip" style={{ background: '#ede9fe', color: '#6d28d9' }}>🤖 AI</span>}
                        {l.rating && <span className="chip chip-warn">{l.rating}</span>}
                        {l.socials?.linkedin && <a className="chip" href={l.socials.linkedin} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>in</a>}
                        {l.socials?.instagram && <a className="chip" href={l.socials.instagram} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>IG</a>}
                        {l.socials?.facebook && <a className="chip" href={l.socials.facebook} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>FB</a>}
                      </div>
                    </td>
                    <td style={{ minWidth: 220 }}>
                      {l.emails?.length ? l.emails.map((e) => <div key={e} style={{ fontWeight: 700 }}>{e}</div>) : phase === 'enriching' && l.website ? <span className="hint" style={{ animation: 'pulse 1.2s infinite' }}>searching…</span> : <span className="hint">—</span>}
                    </td>
                    <td style={{ minWidth: 150, fontWeight: 700 }}>{l.phone || <span className="hint">—</span>}</td>
                    <td style={{ minWidth: 260 }}>
                      {l.address && <div>{l.address}</div>}
                      {l.category && <div className="lead-sub">{l.category}</div>}
                      {l.snippet && <div className="lead-sub">{l.snippet.slice(0, 140)}</div>}
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm" title="Remove this lead" disabled={busy} onClick={(e) => { e.stopPropagation(); removeLeads(new Set([l.id])); }}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint" style={{ marginTop: 10 }}>Source: {PROVIDERS.find(([v]) => v === source)?.[1] || source}. Emails are collected from each company’s public website.</p>
        </>
      )}

      {phase === 'idle' && leads.length === 0 && (
        <div className="card empty" style={{ padding: 50 }}>
          <div style={{ fontSize: '4rem' }}>🎯</div>
          <h2 style={{ color: 'var(--ink)', margin: '10px 0' }}>Type a business type and city, then press Find Leads</h2>
          <p style={{ fontSize: '1.1rem' }}>Example: “Pharma companies” in “Ahmedabad” · “Interior designers” in “Vadodara”</p>
        </div>
      )}

      <div className="card" style={{ marginTop: 24 }}>
        <div className="card-title"><h3>🗂 Saved Searches</h3><span className="chip">{saved.length}</span></div>
        {saved.length === 0 && <div className="empty">Searches are saved here automatically</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', gap: 12 }}>
          {saved.map((s) => (
            <div key={s.id} className="history-item" style={{ margin: 0 }} onClick={() => {
              setForm({ keyword: s.data.keyword, location: s.data.location, count: s.data.count || 10, provider: '' });
              setLeads(s.data.leads || []);
              setSource(s.data.provider);
              setSearchId(s.id);
              setPicked(new Set());
              setPhase('done');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}>
              <div>
                <b>{s.data.keyword}</b> <span className="hint">in {s.data.location || '—'}</span>
                <div className="hint">{s.data.leads?.length || 0} leads · {(s.data.leads || []).filter((l) => l.emails?.length).length} emails · {fullDate(s.created_at)}</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={async (e) => { e.stopPropagation(); await apiFetch(`/api/records?id=${s.id}`, { method: 'DELETE' }); loadSaved(); }}>🗑</button>
            </div>
          ))}
        </div>
      </div>

      {showMail && (
        <DraftsModal leads={leads.filter((l) => picked.has(l.id))} keyword={form.keyword} onClose={() => setShowMail(false)} />
      )}
    </>
  );
}

export default function Page() {
  return (
    <Shell title="AI Lead Scraper" icon="🎯" color="leads" showLang={false}>
      <LeadScraper />
    </Shell>
  );
}
