'use client';
import { useRef, useState } from 'react';
import { PALETTE } from './ChartBox';

function Node({ node, depth, color, open, toggle, path }) {
  const kids = node.children || [];
  const isOpen = open.has(path);
  const hasKids = kids.length > 0;
  return (
    <div className="mm-branch">
      <div className="mm-row">
        <button
          className={`mm-node d${Math.min(depth, 3)} ${hasKids ? 'has' : ''} ${isOpen ? 'open' : ''}`}
          style={{ '--mc': color }}
          onClick={() => hasKids && toggle(path)}
          title={node.detail || ''}
        >
          <span className="mm-title">{node.title}</span>
          {node.detail && (depth >= 3 || !hasKids) && <span className="mm-detail">{node.detail}</span>}
          {hasKids && <span className="mm-toggle">{isOpen ? '−' : `+${kids.length}`}</span>}
        </button>
      </div>
      {hasKids && isOpen && (
        <div className="mm-kids" style={{ '--mc': color }}>
          {kids.map((k, i) => (
            <Node key={i} node={k} depth={depth + 1} color={color} open={open} toggle={toggle} path={`${path}.${i}`} />
          ))}
        </div>
      )}
    </div>
  );
}

function allPaths(node, path = 'r', out = []) {
  if (node.children?.length) {
    out.push(path);
    node.children.forEach((c, i) => allPaths(c, `${path}.${i}`, out));
  }
  return out;
}

function toOutline(node, depth = 0) {
  const pad = '  '.repeat(depth);
  let s = `${pad}${depth ? '- ' : '# '}${node.title}${node.detail ? ` — ${node.detail}` : ''}\n`;
  (node.children || []).forEach((c) => (s += toOutline(c, depth + 1)));
  return s;
}

export default function MindMap({ map }) {
  const [open, setOpen] = useState(() => new Set(['r']));
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const toggle = (p) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(p)) [...n].forEach((x) => (x === p || x.startsWith(p + '.')) && n.delete(x));
      else n.add(p);
      return n;
    });

  const download = async () => {
    setBusy(true);
    try {
      const { toPng } = await import('html-to-image');
      const el = ref.current;
      const url = await toPng(el, { backgroundColor: '#ffffff', pixelRatio: 2, width: el.scrollWidth, height: el.scrollHeight, style: { overflow: 'visible' } });
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(map.title || 'Mind map').replace(/[^\w\s-]/g, '').trim()} - Mind Map.png`;
      a.click();
    } catch (e) {
      alert('Could not create the image: ' + e.message);
    }
    setBusy(false);
  };

  const downloadOutline = () => {
    const blob = new Blob([toOutline(map)], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(map.title || 'Mind map').replace(/[^\w\s-]/g, '').trim()} - Outline.md`;
    a.click();
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="row no-print" style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)', justifyContent: 'space-between' }}>
        <div className="hint" style={{ fontSize: '1rem' }}>Click a topic to open its sub-topics. Hover a point to see its detail.</div>
        <div className="row">
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set(allPaths(map)))}>Expand all</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set(['r']))}>Collapse</button>
          <button className="btn btn-soft btn-sm" onClick={download} disabled={busy}>{busy ? <span className="spinner dark" /> : '⬇'} PNG</button>
          <button className="btn btn-soft btn-sm" onClick={downloadOutline}>⬇ Outline</button>
        </div>
      </div>
      <div className="mm-scroll">
        <div className="mm-canvas" ref={ref}>
          <div className="mm-branch">
            <div className="mm-row">
              <div className="mm-root">{map.title}</div>
            </div>
            <div className="mm-kids root">
              {(map.children || []).map((c, i) => (
                <Node key={i} node={c} depth={1} color={PALETTE[i % PALETTE.length]} open={open} toggle={toggle} path={`r.${i}`} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
