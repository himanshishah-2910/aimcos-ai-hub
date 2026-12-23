'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart,
  BarController,
  LineController,
  DoughnutController,
  PieController,
  RadarController,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  RadialLinearScale,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { apiFetch } from '@/components/Shell';
import { settingsOf } from '@/lib/hrcalc';

Chart.register(BarController, LineController, DoughnutController, PieController, RadarController, BarElement, LineElement, PointElement, ArcElement, RadialLinearScale, CategoryScale, LinearScale, Tooltip, Legend, Filler);

export const COLORS = ['#2563eb', '#16a34a', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#db2777', '#65a30d', '#0f766e', '#9333ea', '#ea580c', '#1e3a8a'];

const KINDS = ['hr_dept', 'hr_emp', 'hr_att', 'hr_leave', 'hr_payroll', 'hr_role', 'hr_training', 'hr_session', 'hr_attempt', 'hr_sop', 'hr_settings'];

const Ctx = createContext(null);
export const useHR = () => useContext(Ctx);

export function HRProvider({ children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const seeded = useRef(false);
  const load = useCallback(async () => {
    try {
      let d = await apiFetch(`/api/hr?kinds=${KINDS.join(',')}`);
      // First visit: fill the demo company so every tab has data to show.
      if (!seeded.current && !(d.data.hr_emp || []).length && !(d.data.hr_dept || []).length) {
        seeded.current = true;
        setSeeding(true);
        await apiFetch('/api/hr/seed', { body: {} });
        d = await apiFetch(`/api/hr?kinds=${KINDS.join(',')}`);
        setSeeding(false);
      }
      setData(d.data);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = useCallback(async (kind, data, id) => {
    const d = await apiFetch('/api/hr', { body: { kind, id, data } });
    setData((prev) => {
      const list = prev[kind] || [];
      const i = list.findIndex((x) => x.id === d.item.id);
      const next = i >= 0 ? list.map((x) => (x.id === d.item.id ? d.item : x)) : [d.item, ...list];
      return { ...prev, [kind]: next };
    });
    return d.item;
  }, []);

  const remove = useCallback(async (kind, id) => {
    await apiFetch(`/api/hr?id=${id}`, { method: 'DELETE' });
    setData((prev) => ({ ...prev, [kind]: (prev[kind] || []).filter((x) => x.id !== id) }));
  }, []);

  const value = useMemo(() => {
    if (!data) return null;
    const depts = [...(data.hr_dept || [])].sort((a, b) => a.data.name.localeCompare(b.data.name));
    const emps = [...(data.hr_emp || [])].sort((a, b) => String(a.data.code || '').localeCompare(String(b.data.code || ''), undefined, { numeric: true }));
    const active = emps.filter((e) => e.data.status !== 'Left');
    const deptById = Object.fromEntries(depts.map((d) => [d.id, d]));
    const empById = Object.fromEntries(emps.map((e) => [e.id, e]));
    const roles = data.hr_role || [];
    const roleById = Object.fromEntries(roles.map((r) => [r.id, r]));
    const settingsRec = (data.hr_settings || [])[0] || null;
    return {
      raw: data,
      depts,
      emps,
      active,
      deptById,
      empById,
      roles,
      roleById,
      settingsRec,
      settings: settingsOf(settingsRec),
      att: data.hr_att || [],
      attOf: (month) => (data.hr_att || []).find((a) => a.data.month === month) || null,
      deptName: (id) => deptById[id]?.data.name || '—',
      empName: (id) => empById[id]?.data.name || '—',
      save,
      remove,
      reload: load,
    };
  }, [data, save, remove, load]);

  if (error) return <div className="empty">Could not load HR data: {error}</div>;
  if (seeding) return <div className="empty">Setting up the demo company (16 employees, 3 months of attendance, payroll, trainings)… about 15 seconds.</div>;
  if (!value) return <div className="empty"><span className="spinner dark" /> Loading HR data…</div>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- small UI pieces ----------
export function Stat({ icon, label, value, sub, color = '#2563eb' }) {
  return (
    <div className="hr-stat" style={{ '--sc': color }}>
      <span className="hr-stat-ic">{icon}</span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        {sub && <em>{sub}</em>}
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide, footer, width }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal hr-modal" style={{ maxWidth: width || (wide ? 1100 : 760) }}>
        <div className="hr-modal-head">
          <h2>{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>
        <div className="hr-modal-body">{children}</div>
        {footer && <div className="hr-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, span }) {
  return (
    <div className="field" style={span ? { gridColumn: `span ${span}` } : undefined}>
      <label>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function EmpSelect({ value, onChange, list, placeholder = 'Select employee', allowAll, style }) {
  const { active, deptName } = useHR();
  const items = list || active;
  return (
    <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value)} style={style}>
      <option value="">{allowAll ? 'All employees' : placeholder}</option>
      {items.map((e) => (
        <option key={e.id} value={e.id}>
          {e.data.name} · {e.data.code} · {deptName(e.data.dept_id)}
        </option>
      ))}
    </select>
  );
}

export function DeptSelect({ value, onChange, allowAll = true, style }) {
  const { depts } = useHR();
  return (
    <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value)} style={style}>
      <option value="">{allowAll ? 'All departments' : 'Select department'}</option>
      {depts.map((d) => (
        <option key={d.id} value={d.id}>
          {d.data.name}
        </option>
      ))}
    </select>
  );
}

export function Avatar({ name, color = '#2563eb', size = 40 }) {
  const ini = String(name || '?')
    .split(/\s+/)
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className="hr-av" style={{ width: size, height: size, background: color + '1f', color, fontSize: size * 0.38 }}>
      {ini}
    </span>
  );
}

export function Empty({ icon = '🗂', text, children }) {
  return (
    <div className="hr-empty">
      <div style={{ fontSize: '2.6rem' }}>{icon}</div>
      <p>{text}</p>
      {children}
    </div>
  );
}

// Multi-series chart (bar / line / doughnut / radar); stacked bars supported
export function HRChart({ type = 'bar', labels = [], datasets = [], height = 280, stacked = false, horizontal = false, money = false, legend, onPick }) {
  const ref = useRef(null);
  const chart = useRef(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const sig = JSON.stringify([type, labels, datasets, stacked, horizontal, money, legend]);
  useEffect(() => {
    const isRound = type === 'doughnut' || type === 'pie';
    const ds = datasets.map((d, i) => {
      const c = d.color || COLORS[i % COLORS.length];
      return {
        label: d.label,
        data: d.data,
        backgroundColor: isRound ? d.colors || labels.map((_, j) => COLORS[j % COLORS.length]) : type === 'line' ? c + '22' : d.colors || c,
        borderColor: isRound ? '#fff' : c,
        borderWidth: type === 'line' ? 3 : isRound ? 2 : 0,
        borderRadius: type === 'bar' ? 6 : 0,
        fill: type === 'line' && d.fill !== false,
        tension: 0.35,
        pointRadius: type === 'line' ? 3 : 0,
        pointBackgroundColor: c,
      };
    });
    const fmt = (v) => (money ? '₹' + Number(v).toLocaleString('en-IN') : Number(v).toLocaleString('en-IN'));
    chart.current?.destroy();
    chart.current = new Chart(ref.current, {
      type,
      data: { labels, datasets: ds },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: horizontal ? 'y' : 'x',
        cutout: type === 'doughnut' ? '62%' : undefined,
        plugins: {
          legend: { display: legend ?? (isRound || datasets.length > 1), position: isRound ? 'right' : 'top', labels: { boxWidth: 12, font: { size: 12 } } },
          tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label ? ctx.dataset.label + ': ' : ''}${fmt(ctx.raw)}` } },
        },
        scales: isRound
          ? undefined
          : type === 'radar'
          ? { r: { beginAtZero: true, max: 100, ticks: { stepSize: 25 } } }
          : {
              [horizontal ? 'y' : 'x']: { stacked, grid: { display: false }, ticks: { font: { size: 11 } } },
              [horizontal ? 'x' : 'y']: { stacked, beginAtZero: true, grid: { color: '#eef2f7' }, ticks: { font: { size: 11 }, precision: 0, callback: (v) => (money ? '₹' + Number(v).toLocaleString('en-IN') : Number(v).toLocaleString('en-IN')) } },
            },
        onClick: (_, els) => els[0] && pickRef.current?.(labels[els[0].index], els[0].index),
      },
    });
    return () => chart.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return (
    <div style={{ height, position: 'relative' }}>
      <canvas ref={ref} />
    </div>
  );
}

export function Panel({ title, right, children, className = '' }) {
  return (
    <div className={`card hr-panel ${className}`}>
      {(title || right) && (
        <div className="card-title">
          <h3>{title}</h3>
          <div className="row" style={{ gap: 8 }}>{right}</div>
        </div>
      )}
      {children}
    </div>
  );
}

// Excel download from rows (array of objects) — several sheets allowed
export async function downloadExcel(filename, sheets) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = XLSX.utils.json_to_sheet(sh.rows.length ? sh.rows : [{ Info: 'No data' }]);
    const cols = Object.keys(sh.rows[0] || { Info: 1 });
    ws['!cols'] = cols.map((c) => ({ wch: Math.min(40, Math.max(10, c.length + 2, ...sh.rows.slice(0, 200).map((r) => String(r[c] ?? '').length + 1))) }));
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

// Print-to-PDF of an HTML string (with charts as images if provided)
export function printHtml(title, html) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('Allow pop-ups to save the PDF');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
  @page{margin:14mm} body{font-family:Arial,Helvetica,sans-serif;color:#0f1e3d;font-size:12.5px;margin:0}
  h1{font-size:20px;margin:0 0 4px;color:#1e3a8a} h2{font-size:15px;color:#1e3a8a;margin:18px 0 8px;border-bottom:2px solid #e2e8f0;padding-bottom:4px}
  .sub{color:#64748b;margin:0 0 12px} table{width:100%;border-collapse:collapse;margin:6px 0 12px} th,td{border:1px solid #e2e8f0;padding:5px 7px;text-align:left;font-size:11.5px}
  th{background:#eef2f8;color:#1e3a8a} .r{text-align:right} img{max-width:100%} .bar{height:4px;background:linear-gradient(90deg,#1e3a8a 70%,#dc2626 70%);margin:6px 0 14px}
  .kpis{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0} .kpi{border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px;min-width:120px} .kpi small{color:#64748b;display:block} .kpi b{font-size:16px}
  </style></head><body>${html}<script>setTimeout(()=>print(),400)</script></body></html>`);
  w.document.close();
}

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function tableHtml(rows) {
  if (!rows.length) return '<p>No data</p>';
  const cols = Object.keys(rows[0]);
  return `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${cols.map((c) => `<td${typeof r[c] === 'number' ? ' class="r"' : ''}>${esc(typeof r[c] === 'number' ? r[c].toLocaleString('en-IN') : r[c])}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

export function fmtDate(d) {
  if (!d) return '—';
  const x = new Date(d);
  return isNaN(x) ? String(d) : x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
