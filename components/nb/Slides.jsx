'use client';
import { useState } from 'react';
import ChartBox from './ChartBox';

export const THEMES = {
  violet: { name: 'Midnight Violet', bg: '1E1B4B', bg2: '312E81', text: 'FFFFFF', sub: 'C7D2FE', accent: 'A78BFA', accent2: 'F472B6', card: '2E2A6B', font: 'Segoe UI' },
  corporate: { name: 'Clean Corporate', bg: 'FFFFFF', bg2: 'EFF6FF', text: '0F172A', sub: '475569', accent: '2563EB', accent2: '0EA5E9', card: 'F1F5F9', font: 'Calibri' },
  sunset: { name: 'Warm Sunset', bg: 'FFF7ED', bg2: 'FFEDD5', text: '431407', sub: '9A3412', accent: 'F97316', accent2: 'E11D48', card: 'FFFFFF', font: 'Segoe UI' },
  emerald: { name: 'Emerald Night', bg: '022C22', bg2: '064E3B', text: 'ECFDF5', sub: 'A7F3D0', accent: '34D399', accent2: 'FBBF24', card: '065F46', font: 'Segoe UI' },
};
const hex = (h) => `#${h}`;

function SlideView({ s, t, i, deck }) {
  const st = { background: `linear-gradient(135deg, ${hex(t.bg)} 0%, ${hex(t.bg2)} 100%)`, color: hex(t.text) };
  const isTitle = s.layout === 'title' || s.layout === 'section' || s.layout === 'closing';
  return (
    <div className="slide" style={st}>
      <div className="slide-bar" style={{ background: `linear-gradient(90deg, ${hex(t.accent)}, ${hex(t.accent2)})` }} />
      {isTitle ? (
        <div className="slide-center">
          {s.layout !== 'title' && <div className="slide-kicker" style={{ color: hex(t.accent) }}>{s.layout === 'section' ? `Section` : 'Summary'}</div>}
          <div className="slide-title big">{s.title || deck.title}</div>
          {(s.subtitle || (i === 0 && deck.subtitle)) && <div className="slide-sub" style={{ color: hex(t.sub) }}>{s.subtitle || deck.subtitle}</div>}
          {s.layout === 'closing' && s.bullets?.length > 0 && (
            <ul className="slide-bullets center">{s.bullets.map((b, j) => <li key={j}><span style={{ background: hex(t.accent) }} />{b}</li>)}</ul>
          )}
        </div>
      ) : (
        <div className="slide-body">
          <div className="slide-title">{s.title}</div>
          {s.layout === 'two_column' ? (
            <div className="slide-cols">
              {[s.left, s.right].map((c, j) => (
                <div key={j} className="slide-card" style={{ background: hex(t.card) }}>
                  <b style={{ color: hex(j ? t.accent2 : t.accent) }}>{c?.heading}</b>
                  <ul className="slide-bullets">{(c?.bullets || []).map((b, k) => <li key={k}><span style={{ background: hex(j ? t.accent2 : t.accent) }} />{b}</li>)}</ul>
                </div>
              ))}
            </div>
          ) : s.layout === 'stats' ? (
            <div className="slide-stats">
              {(s.stats || []).slice(0, 4).map((x, j) => (
                <div key={j} className="slide-card" style={{ background: hex(t.card) }}>
                  <div className="v" style={{ color: hex(j % 2 ? t.accent2 : t.accent) }}>{x.value}</div>
                  <div className="l" style={{ color: hex(t.sub) }}>{x.label}</div>
                </div>
              ))}
            </div>
          ) : s.layout === 'chart' && s.chart?.labels?.length ? (
            <div className="slide-chart" style={{ background: '#fff', borderRadius: 14, padding: 10 }}>
              <ChartBox type={s.chart.type === 'pie' ? 'doughnut' : s.chart.type || 'bar'} labels={s.chart.labels} values={(s.chart.values || []).map(Number)} series={s.chart.series} height={200} />
            </div>
          ) : s.layout === 'quote' ? (
            <div className="slide-quote">
              <div style={{ color: hex(t.accent), fontSize: '3em', lineHeight: 0.6 }}>“</div>
              <div>{s.quote}</div>
              {s.by && <div style={{ color: hex(t.sub), fontSize: '0.6em', marginTop: 8 }}>— {s.by}</div>}
            </div>
          ) : (
            <ul className="slide-bullets">{(s.bullets || []).map((b, j) => <li key={j}><span style={{ background: hex(t.accent) }} />{b}</li>)}</ul>
          )}
        </div>
      )}
      <div className="slide-num" style={{ color: hex(t.sub) }}>{i + 1}</div>
    </div>
  );
}

async function exportPptx(deck, t) {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
  p.title = deck.title;
  const W = 13.33;
  const base = (slide) => {
    slide.background = { color: t.bg };
    slide.addShape(p.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.12, fill: { color: t.accent } });
    slide.addShape(p.ShapeType.ellipse, { x: W - 3.2, y: -1.6, w: 4.6, h: 4.6, fill: { color: t.bg2, transparency: 20 }, line: { type: 'none' } });
  };
  const bullets = (slide, items, x, y, w, h, color) =>
    slide.addText(
      (items || []).map((b) => ({ text: b, options: { bullet: { code: '25CF', color }, paraSpaceAfter: 10 } })),
      { x, y, w, h, fontFace: t.font, fontSize: 20, color: t.text, valign: 'top' }
    );
  (deck.slides || []).forEach((s, i) => {
    const slide = p.addSlide();
    base(slide);
    const isTitle = s.layout === 'title' || s.layout === 'section' || s.layout === 'closing';
    if (isTitle) {
      slide.addText(s.title || deck.title, { x: 0.8, y: 2.3, w: W - 1.6, h: 1.4, fontFace: t.font, fontSize: 44, bold: true, color: t.text, align: 'center' });
      const sub = s.subtitle || (i === 0 ? deck.subtitle : '');
      if (sub) slide.addText(sub, { x: 1, y: 3.7, w: W - 2, h: 0.8, fontFace: t.font, fontSize: 22, color: t.sub, align: 'center' });
      if (s.layout === 'closing' && s.bullets?.length) bullets(slide, s.bullets, 3, 4.6, W - 6, 2.4, t.accent);
      slide.addShape(p.ShapeType.rect, { x: W / 2 - 0.8, y: 3.62, w: 1.6, h: 0.06, fill: { color: t.accent2 } });
    } else {
      slide.addText(s.title || '', { x: 0.7, y: 0.45, w: W - 1.4, h: 0.9, fontFace: t.font, fontSize: 32, bold: true, color: t.text });
      slide.addShape(p.ShapeType.rect, { x: 0.7, y: 1.32, w: 1.2, h: 0.06, fill: { color: t.accent } });
      if (s.layout === 'two_column') {
        [s.left, s.right].forEach((c, j) => {
          const x = 0.7 + j * 6.1;
          slide.addShape(p.ShapeType.roundRect, { x, y: 1.7, w: 5.8, h: 5.1, fill: { color: t.card }, line: { type: 'none' }, rectRadius: 0.15 });
          slide.addText(c?.heading || '', { x: x + 0.3, y: 1.9, w: 5.2, h: 0.6, fontFace: t.font, fontSize: 22, bold: true, color: j ? t.accent2 : t.accent });
          bullets(slide, c?.bullets, x + 0.3, 2.6, 5.2, 4, j ? t.accent2 : t.accent);
        });
      } else if (s.layout === 'stats') {
        const st = (s.stats || []).slice(0, 4);
        const w = (W - 1.4 - (st.length - 1) * 0.3) / Math.max(1, st.length);
        st.forEach((x, j) => {
          const xx = 0.7 + j * (w + 0.3);
          slide.addShape(p.ShapeType.roundRect, { x: xx, y: 2.3, w, h: 3, fill: { color: t.card }, line: { type: 'none' }, rectRadius: 0.15 });
          slide.addText(String(x.value), { x: xx, y: 2.6, w, h: 1.4, fontFace: t.font, fontSize: 40, bold: true, color: j % 2 ? t.accent2 : t.accent, align: 'center' });
          slide.addText(x.label || '', { x: xx + 0.2, y: 4, w: w - 0.4, h: 1, fontFace: t.font, fontSize: 16, color: t.sub, align: 'center' });
        });
      } else if (s.layout === 'chart' && s.chart?.labels?.length) {
        const type = s.chart.type === 'pie' ? p.ChartType.doughnut : s.chart.type === 'line' ? p.ChartType.line : p.ChartType.bar;
        slide.addShape(p.ShapeType.roundRect, { x: 0.7, y: 1.7, w: W - 1.4, h: 5.2, fill: { color: 'FFFFFF' }, line: { type: 'none' }, rectRadius: 0.12 });
        slide.addChart(type, [{ name: s.chart.series || 'Value', labels: s.chart.labels.map(String), values: s.chart.values.map(Number) }], {
          x: 1, y: 1.9, w: W - 2, h: 4.8, chartColors: ['7C3AED', '0EA5E9', 'F97316', '10B981', 'EC4899', 'EAB308'], showLegend: s.chart.type === 'pie', showValue: true, dataLabelFontSize: 12, catAxisLabelFontSize: 13, valAxisLabelFontSize: 12,
        });
      } else if (s.layout === 'quote') {
        slide.addText(`“${s.quote || ''}”`, { x: 1.2, y: 2, w: W - 2.4, h: 3, fontFace: 'Georgia', fontSize: 32, italic: true, color: t.text, align: 'center', valign: 'middle' });
        if (s.by) slide.addText(`— ${s.by}`, { x: 1.2, y: 5.1, w: W - 2.4, h: 0.6, fontFace: t.font, fontSize: 18, color: t.sub, align: 'center' });
      } else {
        bullets(slide, s.bullets, 0.8, 1.75, W - 1.6, 5.3, t.accent);
      }
    }
    slide.addText(String(i + 1), { x: W - 1, y: 7, w: 0.6, h: 0.35, fontSize: 12, color: t.sub, align: 'right' });
    if (s.notes) slide.addNotes(s.notes);
  });
  await p.writeFile({ fileName: `${(deck.title || 'Presentation').replace(/[^\w\s-]/g, '').trim()}.pptx` });
}

export default function Slides({ deck }) {
  const [theme, setTheme] = useState('violet');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(false);
  const t = THEMES[theme];
  return (
    <div>
      <div className="card row no-print" style={{ justifyContent: 'space-between', marginBottom: 18 }}>
        <div className="row">
          <b>Theme:</b>
          {Object.entries(THEMES).map(([k, v]) => (
            <button key={k} className={`theme-dot ${theme === k ? 'on' : ''}`} onClick={() => setTheme(k)} title={v.name} style={{ background: `linear-gradient(135deg, #${v.bg}, #${v.accent})` }}>
              <span>{v.name}</span>
            </button>
          ))}
        </div>
        <div className="row">
          <label className="row" style={{ gap: 6, fontWeight: 700, cursor: 'pointer' }}><input type="checkbox" className="ck" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Speaker notes</label>
          <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); try { await exportPptx(deck, t); } catch (e) { alert(e.message); } setBusy(false); }}>
            {busy ? <span className="spinner" /> : '⬇'} Download PowerPoint
          </button>
        </div>
      </div>
      <div className="slides-grid">
        {(deck.slides || []).map((s, i) => (
          <div key={i}>
            <SlideView s={s} t={t} i={i} deck={deck} />
            {notes && s.notes && <div className="hint" style={{ padding: '8px 4px' }}>🗒 {s.notes}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
