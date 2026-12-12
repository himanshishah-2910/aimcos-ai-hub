'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import { fullDate } from '@/components/ui';

const SERVICE = {
  instagram: { label: 'Instagram', color: '#E1306C', icon: '📸', limit: 2200 },
  linkedin: { label: 'LinkedIn', color: '#0A66C2', icon: '💼', limit: 3000 },
  twitter: { label: 'X (Twitter)', color: '#111827', icon: '𝕏', limit: 280 },
  facebook: { label: 'Facebook', color: '#1877F2', icon: '📘', limit: 5000 },
  threads: { label: 'Threads', color: '#000000', icon: '@', limit: 500 },
};
const svc = (s) => SERVICE[s] || { label: s, color: '#6b7280', icon: '🔗', limit: 3000 };

const STATUS_CHIP = {
  sent: ['chip-ok', '✓ Posted'],
  scheduled: ['chip-warn', '⏱ Scheduled'],
  sending: ['chip-warn', '… Sending'],
  draft: ['', '📝 Draft'],
  error: ['chip-bad', '✗ Error'],
  needs_approval: ['chip-warn', 'Needs approval'],
};

// Resize/convert to JPEG and (optionally) fit Instagram's 4:5 … 1.91:1 ratio with a blurred background
async function prepareImage(file, fitInstagram) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Could not read this image'));
    i.src = url;
  });
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  let ratio = w0 / h0;
  let target = ratio;
  let adjusted = false;
  if (fitInstagram && ratio < 0.8) {
    target = 0.8;
    adjusted = true;
  } else if (fitInstagram && ratio > 1.91) {
    target = 1.91;
    adjusted = true;
  }
  const maxSide = 1440;
  let W;
  let H;
  if (target >= 1) {
    W = Math.min(maxSide, Math.max(w0, Math.round(h0 * target)));
    H = Math.round(W / target);
  } else {
    H = Math.min(maxSide, Math.max(h0, Math.round(w0 / target)));
    W = Math.round(H * target);
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (adjusted) {
    // blurred cover background
    const s = Math.max(W / w0, H / h0);
    ctx.filter = 'blur(40px) brightness(0.9)';
    ctx.drawImage(img, (W - w0 * s) / 2, (H - h0 * s) / 2, w0 * s, h0 * s);
    ctx.filter = 'none';
  }
  const s = Math.min(W / w0, H / h0);
  ctx.drawImage(img, (W - w0 * s) / 2, (H - h0 * s) / 2, w0 * s, h0 * s);
  URL.revokeObjectURL(url);
  let q = 0.9;
  let dataUrl = c.toDataURL('image/jpeg', q);
  while (dataUrl.length > 3_800_000 && q > 0.5) {
    q -= 0.1;
    dataUrl = c.toDataURL('image/jpeg', q);
  }
  return { dataUrl, b64: dataUrl.split(',')[1], mime: 'image/jpeg', w: W, h: H, origW: w0, origH: h0, adjusted };
}

function ratioLabel(w, h) {
  const r = w / h;
  if (Math.abs(r - 1) < 0.02) return '1:1 square';
  if (Math.abs(r - 0.8) < 0.02) return '4:5 portrait';
  if (Math.abs(r - 1.91) < 0.03) return '1.91:1 landscape';
  if (Math.abs(r - 16 / 9) < 0.03) return '16:9';
  if (Math.abs(r - 9 / 16) < 0.03) return '9:16';
  return `${r.toFixed(2)}:1`;
}

function ChannelAvatar({ c, size = 52 }) {
  const v = svc(c.service);
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      {c.avatar ? (
        <img src={c.avatar} alt="" style={{ width: size, height: size, borderRadius: 16, objectFit: 'cover' }} />
      ) : (
        <div className="avatar" style={{ width: size, height: size, background: v.color }}>{v.icon}</div>
      )}
      <span style={{ position: 'absolute', right: -6, bottom: -6, width: 26, height: 26, borderRadius: 9, background: v.color, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 800, border: '2px solid #fff' }}>
        {v.icon}
      </span>
    </div>
  );
}

function SocialStudio() {
  const { toast } = useHub();
  const [ov, setOv] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState(new Set());
  const [img, setImg] = useState(null); // {dataUrl,w,h,url,uploading,adjusted}
  const [fitIG, setFitIG] = useState(true);
  const [brief, setBrief] = useState('');
  const [tone, setTone] = useState('Professional & engaging');
  const [lang, setLang] = useState('en');
  const [aiBusy, setAiBusy] = useState(false);
  const [same, setSame] = useState(false);
  const [common, setCommon] = useState('');
  const [caps, setCaps] = useState({}); // channelId -> text
  const [alt, setAlt] = useState('');
  const [mode, setMode] = useState('shareNow');
  const [when, setWhen] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [results, setResults] = useState(null);
  const [posts, setPosts] = useState([]);
  const [postFilter, setPostFilter] = useState('');
  const [postsBusy, setPostsBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null);
  const lastFile = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const d = await apiFetch('/api/social', { body: { op: 'overview' } });
      setOv(d);
      setSel(new Set(d.channels.filter((c) => !c.isDisconnected && !c.isLocked).map((c) => c.id)));
    } catch (e) {
      setErr(e.message);
    }
    setLoading(false);
  }, []);

  const loadPosts = useCallback(async (status = postFilter) => {
    setPostsBusy(true);
    try {
      const d = await apiFetch('/api/social', { body: { op: 'posts', status: status ? [status] : undefined } });
      setPosts(d.posts);
    } catch (e) {
      toast(e.message, 'error');
    }
    setPostsBusy(false);
  }, [postFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (ov) loadPosts(postFilter);
  }, [ov, postFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const channels = ov?.channels || [];
  const chosen = channels.filter((c) => sel.has(c.id));
  const byId = Object.fromEntries(channels.map((c) => [c.id, c]));

  const handleFile = async (file, fit = fitIG) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Please choose an image file (JPG / PNG / WEBP)', 'error');
    lastFile.current = file;
    try {
      const p = await prepareImage(file, fit);
      setImg({ ...p, uploading: true, url: null });
      setResults(null);
      const r = await apiFetch('/api/social/media', { body: { b64: p.b64, mime: p.mime } });
      setImg((cur) => (cur && cur.dataUrl === p.dataUrl ? { ...cur, uploading: false, url: r.url } : cur));
    } catch (e) {
      toast(e.message, 'error');
      setImg(null);
    }
  };

  const toggleFit = (v) => {
    setFitIG(v);
    if (lastFile.current) handleFile(lastFile.current, v);
  };

  const aiWrite = async () => {
    setAiBusy(true);
    try {
      const d = await apiFetch('/api/social/caption', {
        body: { brief, tone, lang, imageUrl: img?.url || undefined, platforms: [...new Set(chosen.map((c) => c.service))] },
      });
      const next = {};
      for (const c of chosen) next[c.id] = d[c.service] || d.instagram || d.linkedin || '';
      setCaps(next);
      setCommon(d.linkedin || d.instagram || '');
      if (d.alt_text) setAlt(d.alt_text);
      setSame(false);
      toast('Captions written for each platform ✓', 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
    setAiBusy(false);
  };

  const textFor = (c) => (same ? common : caps[c.id] ?? common);

  const problems = [];
  if (!chosen.length) problems.push('Select at least one channel');
  if (chosen.some((c) => c.service === 'instagram') && !img?.url) problems.push('Instagram needs an image');
  if (img?.uploading) problems.push('Image is still uploading');
  for (const c of chosen) {
    const t = textFor(c);
    if (t.length > svc(c.service).limit) problems.push(`${svc(c.service).label} caption is too long (${t.length}/${svc(c.service).limit})`);
  }
  if (!img && chosen.every((c) => !textFor(c).trim())) problems.push('Add an image or a caption');
  if (mode === 'customScheduled' && !when) problems.push('Pick a date and time');

  const publish = async () => {
    setPublishing(true);
    setResults(null);
    try {
      const captions = {};
      for (const c of chosen) captions[c.id] = textFor(c);
      const d = await apiFetch('/api/social', {
        body: {
          op: 'publish',
          channelIds: chosen.map((c) => c.id),
          captions,
          text: common,
          imageUrl: img?.url,
          altText: alt,
          mode: mode === 'draft' ? 'addToQueue' : mode,
          draft: mode === 'draft',
          dueAt: mode === 'customScheduled' ? new Date(when).toISOString() : undefined,
        },
      });
      setResults(d.results);
      const ok = d.results.filter((r) => r.ok).length;
      toast(`${ok} of ${d.results.length} channel(s) ${mode === 'shareNow' ? 'posted' : mode === 'draft' ? 'saved as draft' : 'scheduled'} ✓`, ok === d.results.length ? 'ok' : 'error');
      setTimeout(() => loadPosts(postFilter), 2500);
    } catch (e) {
      toast(e.message, 'error');
    }
    setPublishing(false);
  };

  const reset = () => {
    setImg(null);
    lastFile.current = null;
    setBrief('');
    setCaps({});
    setCommon('');
    setAlt('');
    setResults(null);
    setMode('shareNow');
    setWhen('');
  };

  if (loading) return <div className="loading-screen"><span className="spinner dark" style={{ width: 40, height: 40 }} /></div>;
  if (err)
    return (
      <div className="card empty" style={{ padding: 60, maxWidth: 800, margin: '40px auto' }}>
        <div style={{ fontSize: '3.5rem' }}>📣</div>
        <h2 style={{ color: 'var(--ink)', margin: '12px 0' }}>Connect Buffer to start posting</h2>
        <p style={{ fontSize: '1.1rem' }}>{err}</p>
        <a href="/settings" className="btn btn-primary btn-lg" style={{ marginTop: 10 }}>⚙ Open Settings → Buffer</a>
      </div>
    );

  return (
    <div className="social-grid">
      {/* LEFT: channels */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="card">
          <div className="card-title">
            <h3>🔗 Connected Channels</h3>
            <button className="btn btn-ghost btn-sm" onClick={load}>↻</button>
          </div>
          <div className="hint" style={{ marginBottom: 14 }}>Buffer: {ov.account.email} · {ov.organization.name}</div>
          {channels.length === 0 && <div className="empty">No channels connected in Buffer yet</div>}
          {channels.map((c) => {
            const on = sel.has(c.id);
            const bad = c.isDisconnected || c.isLocked;
            return (
              <div
                key={c.id}
                className="history-item"
                style={{ gap: 14, justifyContent: 'flex-start', borderColor: on ? svc(c.service).color : 'transparent', background: on ? '#fff' : '#f9fafb', opacity: bad ? 0.6 : 1 }}
                onClick={() => !bad && setSel((p) => { const n = new Set(p); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })}
              >
                <input type="checkbox" className="ck" checked={on} readOnly disabled={bad} />
                <ChannelAvatar c={c} />
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.displayName || c.name}</b>
                  <div className="hint">{svc(c.service).label} · {c.type}</div>
                  {bad && <span className="chip chip-bad">{c.isDisconnected ? 'Reconnect in Buffer' : 'Locked'}</span>}
                </div>
              </div>
            );
          })}
          <a className="btn btn-ghost btn-block" style={{ marginTop: 6 }} href="https://publish.buffer.com/channels/connect" target="_blank" rel="noreferrer">➕ Connect more in Buffer</a>
        </div>
      </div>

      {/* CENTER: composer */}
      <div className="card">
        <div className="card-title">
          <h2>✍️ Create Post</h2>
          <button className="btn btn-ghost btn-sm" onClick={reset}>New post</button>
        </div>

        {/* image */}
        <div
          className={`dropzone ${drag ? 'drag' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); handleFile(e.dataTransfer.files?.[0]); }}
        >
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
          {img ? (
            <div style={{ display: 'flex', gap: 18, alignItems: 'center', width: '100%' }}>
              <img src={img.dataUrl} alt="" style={{ width: 170, height: 170, objectFit: 'contain', borderRadius: 14, background: '#f3f4f6' }} />
              <div style={{ textAlign: 'left', flex: 1 }}>
                <b style={{ fontSize: '1.1rem' }}>{img.w}×{img.h} · {ratioLabel(img.w, img.h)}</b>
                <div className="hint" style={{ margin: '6px 0' }}>
                  {img.adjusted ? `Adjusted from ${img.origW}×${img.origH} to fit Instagram` : 'Instagram-ready size ✓'}
                </div>
                {img.uploading ? <span className="chip chip-warn"><span className="spinner dark" style={{ width: 14, height: 14, borderWidth: 2 }} /> Uploading…</span> : <span className="chip chip-ok">✓ Uploaded — ready to post</span>}
                <div className="hint" style={{ marginTop: 8 }}>Click to change image</div>
              </div>
            </div>
          ) : (
            <>
              <div style={{ fontSize: '3rem' }}>🖼️</div>
              <b style={{ fontSize: '1.2rem' }}>Drop your image here or click to upload</b>
              <div className="hint">Made in ChatGPT, Canva or anywhere — JPG / PNG / WEBP</div>
            </>
          )}
        </div>
        <label className="row" style={{ gap: 8, margin: '10px 0 18px', fontWeight: 700, cursor: 'pointer' }}>
          <input type="checkbox" className="ck" checked={fitIG} onChange={(e) => toggleFit(e.target.checked)} />
          Auto-fit image for Instagram (4:5 to 1.91:1)
        </label>

        {/* AI captions */}
        <div className="rcard" style={{ background: 'var(--soft)', borderColor: 'transparent', marginBottom: 18 }}>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>✨ What is this post about? (AI reads the image too)</label>
            <input className="input" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. Our AI workshop in Vadodara this Saturday — learn AI agents live" />
          </div>
          <div className="row">
            <select className="select" style={{ width: 230 }} value={tone} onChange={(e) => setTone(e.target.value)}>
              {['Professional & engaging', 'Friendly & casual', 'Bold & exciting', 'Educational', 'Celebratory'].map((t) => <option key={t}>{t}</option>)}
            </select>
            <select className="select" style={{ width: 150 }} value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="gu">Gujarati</option>
            </select>
            <button className="btn btn-primary grow" onClick={aiWrite} disabled={aiBusy || (!brief && !img?.url) || !chosen.length}>
              {aiBusy ? <span className="spinner" /> : '✨'} AI Write Captions
            </button>
          </div>
        </div>

        {/* captions */}
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="label">Captions</div>
          <label className="row" style={{ gap: 8, fontWeight: 700, cursor: 'pointer' }}>
            <input type="checkbox" className="ck" checked={same} onChange={(e) => setSame(e.target.checked)} /> Same caption for all
          </label>
        </div>
        {same ? (
          <div className="field">
            <textarea className="textarea" style={{ minHeight: 170 }} value={common} onChange={(e) => setCommon(e.target.value)} placeholder="Write your caption…" />
            <div className="hint">{common.length} characters{chosen.some((c) => c.service === 'twitter') && common.length > 280 ? ' — too long for X (280 max)' : ''}</div>
          </div>
        ) : (
          chosen.map((c) => {
            const t = textFor(c);
            const lim = svc(c.service).limit;
            return (
              <div key={c.id} className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="chip" style={{ background: svc(c.service).color, color: '#fff' }}>{svc(c.service).icon} {svc(c.service).label}</span>
                  <span className="hint">{c.displayName || c.name}</span>
                </label>
                <textarea className="textarea" style={{ minHeight: c.service === 'twitter' ? 90 : 150 }} value={t} onChange={(e) => setCaps((p) => ({ ...p, [c.id]: e.target.value }))} placeholder={`Caption for ${svc(c.service).label}…`} />
                <div className="hint" style={{ color: t.length > lim ? 'var(--bad)' : undefined, fontWeight: t.length > lim ? 800 : 500 }}>{t.length} / {lim}</div>
              </div>
            );
          })
        )}

        {/* when */}
        <div className="label" style={{ margin: '6px 0 10px' }}>When to post</div>
        <div className="tabs" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          {[['shareNow', '🚀 Post now'], ['addToQueue', '⏱ Buffer queue'], ['customScheduled', '📅 Schedule'], ['draft', '📝 Draft in Buffer']].map(([k, l]) => (
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>
          ))}
        </div>
        {mode === 'customScheduled' && (
          <input type="datetime-local" className="input" style={{ marginBottom: 12 }} value={when} min={new Date(Date.now() + 5 * 60000).toISOString().slice(0, 16)} onChange={(e) => setWhen(e.target.value)} />
        )}
        {problems.length > 0 && <div className="hint" style={{ marginBottom: 10, color: '#b45309', fontWeight: 700 }}>⚠ {problems[0]}</div>}
        <button className="btn btn-xl btn-block btn-primary" onClick={publish} disabled={publishing || problems.length > 0}>
          {publishing ? <span className="spinner" /> : mode === 'shareNow' ? '🚀' : mode === 'draft' ? '📝' : '⏱'}{' '}
          {mode === 'shareNow' ? 'Publish now' : mode === 'draft' ? 'Save draft' : 'Schedule'} to {chosen.length} channel{chosen.length !== 1 ? 's' : ''}
        </button>

        {results && (
          <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {results.map((r) => (
              <div key={r.channelId} className={`rcard ${r.ok ? 'sent' : 'err'}`} style={{ padding: 14 }}>
                <b>{svc(r.service).icon} {r.name || svc(r.service).label}</b> — {r.ok ? `✓ ${r.post?.status === 'sent' ? 'Posted' : r.post?.status === 'draft' ? 'Saved as draft' : 'Sent to Buffer'}` : `✗ ${r.error}`}
                {r.ok && r.post?.externalLink && <a href={r.post.externalLink} target="_blank" rel="noreferrer" style={{ marginLeft: 10, fontWeight: 800, color: 'var(--c1)' }}>Open post ↗</a>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* RIGHT: preview + recent */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="card">
          <div className="card-title"><h3>👁 Preview</h3></div>
          {chosen.length === 0 ? (
            <div className="empty">Select a channel</div>
          ) : (
            chosen.slice(0, 3).map((c) => (
              <div key={c.id} style={{ border: '2px solid var(--line)', borderRadius: 18, overflow: 'hidden', marginBottom: 14 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 14px' }}>
                  <ChannelAvatar c={c} size={36} />
                  <b>{c.displayName || c.name}</b>
                  <span className="hint" style={{ marginLeft: 'auto' }}>{svc(c.service).label}</span>
                </div>
                {c.service !== 'twitter' && img && <img src={img.dataUrl} alt="" style={{ width: '100%', display: 'block', background: '#f3f4f6' }} />}
                <div style={{ padding: '10px 14px', whiteSpace: 'pre-wrap', fontSize: '0.95rem', lineHeight: 1.5, maxHeight: 160, overflowY: 'auto' }}>
                  {textFor(c) || <span className="hint">Caption will appear here</span>}
                </div>
                {c.service === 'twitter' && img && <img src={img.dataUrl} alt="" style={{ width: 'calc(100% - 28px)', margin: '0 14px 14px', borderRadius: 14, display: 'block' }} />}
              </div>
            ))
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <h3>🗂 Recent Posts</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => loadPosts(postFilter)} disabled={postsBusy}>{postsBusy ? <span className="spinner dark" /> : '↻'}</button>
          </div>
          <div className="tabs" style={{ marginBottom: 12 }}>
            {[['', 'All'], ['scheduled', 'Scheduled'], ['sent', 'Posted'], ['error', 'Errors']].map(([k, l]) => (
              <button key={k} className={postFilter === k ? 'on' : ''} onClick={() => setPostFilter(k)}>{l}</button>
            ))}
          </div>
          {posts.length === 0 && !postsBusy && <div className="empty">No posts here yet</div>}
          {posts.map((p) => {
            const c = byId[p.channelId];
            const [cls, label] = STATUS_CHIP[p.status] || ['', p.status];
            const thumb = p.assets?.find((a) => a.source)?.source;
            return (
              <div key={p.id} style={{ display: 'flex', gap: 12, padding: '12px 0', borderTop: '1px solid var(--line)' }}>
                {c ? <ChannelAvatar c={c} size={40} /> : <div className="avatar" style={{ width: 40, height: 40, background: '#9ca3af' }}>?</div>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`chip ${cls}`}>{label}</span>
                    <span className="hint">{fullDate(p.sentAt || p.dueAt || p.createdAt)}</span>
                  </div>
                  <div style={{ fontSize: '0.92rem', marginTop: 6, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{p.text || '(no text)'}</div>
                  {p.error?.message && <div style={{ color: 'var(--bad)', fontSize: '0.85rem', marginTop: 4 }}>{p.error.message}</div>}
                  {p.externalLink && <a href={p.externalLink} target="_blank" rel="noreferrer" style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--c1)' }}>Open ↗</a>}
                </div>
                {thumb && <img src={thumb} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover' }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="Auto Posting & Marketing" icon="📣" color="social" showLang={false}>
      <SocialStudio />
    </Shell>
  );
}
