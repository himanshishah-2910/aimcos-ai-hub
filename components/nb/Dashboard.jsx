'use client';
import { useMemo, useRef, useState } from 'react';
import ChartBox, { fmtNum, PALETTE } from './ChartBox';

const num = (v) => {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[,₹$€£%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

function findTable(tables, src, name) {
  return tables.find((t) => t.name === name && (!src || t.source === src)) || tables.find((t) => t.name === name) || tables[0];
}
const col = (t, c) => (t?.columns || []).findIndex((x) => String(x).toLowerCase() === String(c || '').toLowerCase());

function bucketOf(v, bucket) {
  if (!bucket || bucket === 'none') return String(v ?? '(blank)');
  const d = new Date(v);
  if (isNaN(d)) return String(v ?? '(blank)');
  return bucket === 'year' ? String(d.getFullYear()) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function aggregate(rows, yi, agg) {
  if (agg === 'count' || yi < 0) return rows.length;
  const ns = rows.map((r) => num(r[yi])).filter((n) => n !== null);
  if (!ns.length) return 0;
  if (agg === 'avg') return ns.reduce((a, b) => a + b, 0) / ns.length;
  if (agg === 'min') return Math.min(...ns);
  if (agg === 'max') return Math.max(...ns);
  if (agg === 'distinct') return new Set(rows.map((r) => r[yi])).size;
  return ns.reduce((a, b) => a + b, 0);
}

export function computeDashboard(spec, tables, filters) {
  const filtered = (t) =>
    (t?.rows || []).filter((r) =>
      Object.entries(filters).every(([c, v]) => {
        if (v === '' || v === undefined) return true;
        const i = col(t, c);
        return i < 0 || String(r[i]) === String(v);
      })
    );
  const kpis = (spec.kpis || []).map((k) => {
    const t = findTable(tables, k.source, k.table);
    const rows = filtered(t);
    const i = col(t, k.column);
    const agg = k.agg === 'distinct' ? 'distinct' : i < 0 ? 'count' : k.agg || 'sum';
    return { ...k, value: aggregate(rows, i, agg) };
  });
  const charts = (spec.charts || []).map((c) => {
    const t = findTable(tables, c.source, c.table);
    const rows = filtered(t);
    const xi = col(t, c.x);
    const yi = col(t, c.y);
    if (xi < 0) return { ...c, labels: [], values: [] };
    const groups = {};
    rows.forEach((r) => {
      const k = bucketOf(r[xi], c.bucket);
      (groups[k] = groups[k] || []).push(r);
    });
    let pairs = Object.entries(groups).map(([k, rs]) => [k, Math.round(aggregate(rs, yi, yi < 0 ? 'count' : c.agg || 'sum') * 100) / 100]);
    const isTime = c.type === 'line' || (c.bucket && c.bucket !== 'none');
    if (isTime) pairs.sort((a, b) => (a[0] > b[0] ? 1 : -1));
    else pairs.sort((a, b) => b[1] - a[1]);
    const top = c.top || 10;
    if (!isTime && pairs.length > top) {
      const rest = pairs.slice(top);
      pairs = pairs.slice(0, top);
      if (c.type === 'pie' || c.type === 'doughnut') pairs.push(['Others', Math.round(rest.reduce((a, p) => a + p[1], 0) * 100) / 100]);
    }
    return { ...c, column: t?.columns?.[xi], labels: pairs.map((p) => p[0]), values: pairs.map((p) => p[1]) };
  });
  return { kpis, charts };
}

export default function Dashboard({ data, tables = [], title }) {
  const { mode, spec } = data;
  const [filters, setFilters] = useState({});
  const [q, setQ] = useState('');
  const chartRefs = useRef({});

  const filterOptions = useMemo(() => {
    if (mode !== 'table') return [];
    return (spec.filters || [])
      .map((c) => {
        const t = tables.find((tb) => col(tb, c) >= 0);
        if (!t) return null;
        const i = col(t, c);
        const vals = [...new Set(t.rows.map((r) => String(r[i] ?? '')).filter(Boolean))].sort().slice(0, 200);
        return { column: t.columns[i], values: vals };
      })
      .filter(Boolean);
  }, [mode, spec, tables]);

  const out = useMemo(() => (mode === 'table' ? computeDashboard(spec, tables, filters) : { kpis: spec.kpis || [], charts: (spec.charts || []).map((c) => ({ ...c, labels: (c.data || []).map((d) => d.label), values: (c.data || []).map((d) => num(d.value) ?? 0) })) }), [mode, spec, tables, filters]);

  const mainTable = tables[0];
  const tableRows = useMemo(() => {
    if (!mainTable) return [];
    let rows = mainTable.rows.filter((r) =>
      Object.entries(filters).every(([c, v]) => {
        const i = col(mainTable, c);
        return !v || i < 0 || String(r[i]) === String(v);
      })
    );
    if (q) rows = rows.filter((r) => r.some((v) => String(v).toLowerCase().includes(q.toLowerCase())));
    return rows;
  }, [mainTable, filters, q]);

  const active = Object.entries(filters).filter(([, v]) => v);

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(out.kpis.map((k) => ({ KPI: k.label, Value: k.value, Note: k.note || '' }))), 'KPIs');
    out.charts.forEach((c, i) => {
      const ws = XLSX.utils.json_to_sheet(c.labels.map((l, j) => ({ [c.column || 'Label']: l, Value: c.values[j] })));
      XLSX.utils.book_append_sheet(wb, ws, `${i + 1} ${c.title}`.replace(/[\\/?*[\]:]/g, '').slice(0, 30));
    });
    if (mainTable) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([mainTable.columns, ...tableRows]), 'Data');
    if (spec.insights?.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(spec.insights.map((x) => ({ Insight: x }))), 'Insights');
    XLSX.writeFile(wb, `${(title || spec.title || 'Dashboard').replace(/[^\w\s-]/g, '').trim()} - Dashboard.xlsx`);
  };

  const pick = (c) => (label) => {
    if (mode !== 'table' || !c.column || label === 'Others') return;
    setFilters((f) => ({ ...f, [c.column]: f[c.column] === label ? '' : label }));
  };

  return (
    <div className="nb-dash">
      <div className="nb-dash-head">
        <div>
          <h2>{spec.title || 'Dashboard'}</h2>
          {spec.subtitle && <p>{spec.subtitle}</p>}
        </div>
        <div className="row no-print">
          <button className="btn btn-soft" onClick={exportExcel}>⬇ Excel</button>
          <button className="btn btn-soft" onClick={() => window.print()}>🖨 PDF</button>
        </div>
      </div>

      {mode === 'table' && (filterOptions.length > 0 || active.length > 0) && (
        <div className="nb-filters no-print">
          {filterOptions.map((f) => (
            <label key={f.column}>
              <span>{f.column}</span>
              <select className="select" value={filters[f.column] || ''} onChange={(e) => setFilters({ ...filters, [f.column]: e.target.value })}>
                <option value="">All</option>
                {f.values.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
          ))}
          {active.length > 0 && <button className="btn btn-ghost" onClick={() => setFilters({})}>✕ Clear filters ({active.length})</button>}
        </div>
      )}
      {active.length > 0 && (
        <div className="row" style={{ marginBottom: 14 }}>
          {active.map(([c, v]) => <span key={c} className="chip" style={{ fontSize: '0.95rem' }}>{c}: <b>{v}</b></span>)}
        </div>
      )}

      <div className="nb-kpis">
        {out.kpis.map((k, i) => (
          <div key={i} className="nb-kpi" style={{ '--k': PALETTE[i % PALETTE.length] }}>
            <div className="lbl">{k.label}</div>
            <div className="val">{typeof k.value === 'number' ? fmtNum(k.value, k.format) : k.value}</div>
            {k.note && <div className="note">{k.note}</div>}
          </div>
        ))}
      </div>

      {out.charts.length > 0 && (
        <div className="nb-charts">
          {out.charts.map((c, i) =>
            c.labels.length ? (
              <div key={i} className="card nb-chart">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <h3>{c.title}</h3>
                  <button className="btn btn-ghost btn-sm no-print" title="Download PNG" onClick={() => { const ch = chartRefs.current[i]; if (ch) { const a = document.createElement('a'); a.href = ch.toBase64Image('image/png', 1); a.download = `${c.title}.png`; a.click(); } }}>⬇</button>
                </div>
                {c.why && <div className="hint" style={{ marginBottom: 10 }}>{c.why}{mode === 'table' && c.column ? ' · click a bar/slice to filter' : ''}</div>}
                <ChartBox type={c.type} labels={c.labels} values={c.values} series={c.y || 'Value'} onPick={pick(c)} chartRef={{ set current(v) { chartRefs.current[i] = v; } }} />
              </div>
            ) : null
          )}
        </div>
      )}

      {(spec.insights?.length > 0 || spec.timeline?.length > 0) && (
        <div className="grid2" style={{ marginTop: 20 }}>
          {spec.insights?.length > 0 && (
            <div className="card">
              <h3 style={{ marginBottom: 12 }}>💡 Key insights</h3>
              <ul className="list-clean" style={{ fontSize: '1.05rem' }}>{spec.insights.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
          {spec.timeline?.length > 0 && (
            <div className="card">
              <h3 style={{ marginBottom: 12 }}>🗓 Timeline</h3>
              {spec.timeline.map((t, i) => (
                <div key={i} className="row" style={{ alignItems: 'flex-start', padding: '8px 0', borderTop: i ? '1px solid var(--line)' : 0 }}>
                  <b style={{ minWidth: 110, color: 'var(--c1)' }}>{t.date}</b>
                  <span>{t.event}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'table' && mainTable && (
        <div className="card no-print" style={{ marginTop: 20 }}>
          <div className="card-title">
            <h3>🗂 Data — {mainTable.name} ({tableRows.length} rows)</h3>
            <input className="input" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Search rows" />
          </div>
          <div className="table-wrap" style={{ maxHeight: 420, overflow: 'auto' }}>
            <table className="leads">
              <thead><tr>{mainTable.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{tableRows.slice(0, 200).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{String(v)}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {tableRows.length > 200 && <div className="hint" style={{ marginTop: 8 }}>Showing first 200 rows — download Excel for all.</div>}
        </div>
      )}
    </div>
  );
}
