// Notebook helpers (server)
import { rpc, httpError } from './server';

export function chunkText(text, size = 1200, overlap = 150) {
  const clean = String(text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  const paras = clean.split(/\n\s*\n/);
  const chunks = [];
  let cur = '';
  const push = () => {
    if (cur.trim()) chunks.push(cur.trim());
  };
  for (let p of paras) {
    while (p.length > size) {
      // very long paragraph: hard split on sentence/space
      let cut = p.lastIndexOf('. ', size);
      if (cut < size * 0.5) cut = p.lastIndexOf(' ', size);
      if (cut < size * 0.5) cut = size;
      if (cur) {
        push();
        cur = '';
      }
      chunks.push(p.slice(0, cut + 1).trim());
      p = p.slice(Math.max(0, cut + 1 - overlap));
    }
    if ((cur + '\n\n' + p).length > size && cur) {
      push();
      cur = cur.slice(-overlap) + '\n\n' + p;
    } else cur = cur ? cur + '\n\n' + p : p;
  }
  push();
  return chunks.slice(0, 4000);
}

// Turn tables into searchable text lines (first rows) so chat can find specific records
export function tablesToText(tables = [], maxRows = 3000) {
  return tables
    .map((t) => {
      const cols = t.columns || [];
      const lines = (t.rows || []).slice(0, maxRows).map((r) => cols.map((c, i) => `${c}: ${r[i] ?? ''}`).join(' | '));
      return `### Table: ${t.name} (${(t.rows || []).length} rows; columns: ${cols.join(', ')})\n${lines.join('\n')}`;
    })
    .join('\n\n');
}

// Concatenate sources for an LLM, keeping within a character budget by sampling evenly
export function gatherText(sources = [], budget = 160000) {
  const parts = sources.map((s) => ({ name: s.name, text: String(s.body || '') }));
  const total = parts.reduce((a, p) => a + p.text.length, 0);
  if (total <= budget) return parts.map((p) => `=== SOURCE: ${p.name} ===\n${p.text}`).join('\n\n');
  return parts
    .map((p) => {
      const share = Math.max(2000, Math.floor((p.text.length / total) * budget));
      if (p.text.length <= share) return `=== SOURCE: ${p.name} ===\n${p.text}`;
      const pieces = 12;
      const each = Math.floor(share / pieces);
      const step = Math.floor(p.text.length / pieces);
      const out = [];
      for (let i = 0; i < pieces; i++) out.push(p.text.slice(i * step, i * step + each));
      return `=== SOURCE: ${p.name} (long — evenly sampled excerpts) ===\n${out.join('\n[…]\n')}`;
    })
    .join('\n\n');
}

export async function loadContent(token, nb, ids, withTables = false) {
  return (await rpc('ah_nb_content', { t: token, nb, ids: ids?.length ? ids : null, with_tables: withTables })) || [];
}

export async function loadTables(token, nb, ids) {
  return (await rpc('ah_nb_tables', { t: token, nb, ids: ids?.length ? ids : null })) || [];
}

const num = (v) => {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[,₹$€£%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

// Column profile for the AI (types, stats, top values)
export function profileTables(tables = []) {
  return tables.map((t) => {
    const cols = (t.columns || []).map((c, i) => {
      const vals = (t.rows || []).map((r) => r[i]).filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
      const nums = vals.map(num).filter((n) => n !== null);
      const isNum = vals.length > 0 && nums.length / vals.length > 0.85;
      const isDate = !isNum && vals.length > 0 && vals.slice(0, 30).filter((v) => !isNaN(Date.parse(v)) && /\d{4}|\d{1,2}[/-]\d{1,2}/.test(String(v))).length > 20;
      const p = { name: c, type: isNum ? 'number' : isDate ? 'date' : 'text', filled: vals.length };
      if (isNum) {
        p.min = Math.min(...nums);
        p.max = Math.max(...nums);
        p.sum = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
        p.avg = Math.round((p.sum / nums.length) * 100) / 100;
      } else {
        const counts = {};
        vals.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
        const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        p.distinct = entries.length;
        p.top = entries.slice(0, 8).map(([v, n]) => `${String(v).slice(0, 40)} (${n})`);
      }
      return p;
    });
    return { source: t.source, table: t.name, rows: (t.rows || []).length, columns: cols, sample: (t.rows || []).slice(0, 5) };
  });
}

// Exact calculations on table data, used by the chatbot tool
export function queryTable(tables, args = {}) {
  const t =
    tables.find((x) => x.name === args.table && (!args.source || x.source === args.source)) ||
    tables.find((x) => x.name === args.table) ||
    tables[0];
  if (!t) return { error: 'No table data in the selected sources' };
  const cols = t.columns || [];
  const ci = (name) => cols.findIndex((c) => String(c).toLowerCase() === String(name || '').toLowerCase());
  let rows = t.rows || [];
  for (const f of args.filters || []) {
    const i = ci(f.column);
    if (i < 0) continue;
    const val = String(f.value ?? '').toLowerCase();
    rows = rows.filter((r) => {
      const v = r[i];
      const s = String(v ?? '').toLowerCase();
      switch (f.op) {
        case 'contains':
          return s.includes(val);
        case '!=':
          return s !== val;
        case '>':
          return num(v) > num(f.value);
        case '<':
          return num(v) < num(f.value);
        case '>=':
          return num(v) >= num(f.value);
        case '<=':
          return num(v) <= num(f.value);
        default:
          return s === val;
      }
    });
  }
  const agg = args.agg || 'count';
  const vi = ci(args.value_column);
  const calc = (rs) => {
    if (agg === 'count') return rs.length;
    const ns = rs.map((r) => num(r[vi])).filter((n) => n !== null);
    if (!ns.length) return null;
    if (agg === 'sum') return Math.round(ns.reduce((a, b) => a + b, 0) * 100) / 100;
    if (agg === 'avg') return Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 100) / 100;
    if (agg === 'min') return Math.min(...ns);
    if (agg === 'max') return Math.max(...ns);
    return rs.length;
  };
  if (agg === 'list') {
    return { table: t.name, columns: cols, rows: rows.slice(0, Math.min(args.limit || 20, 50)), matched: rows.length };
  }
  const gi = ci(args.group_by);
  if (gi >= 0) {
    const groups = {};
    rows.forEach((r) => {
      const k = String(r[gi] ?? '(blank)');
      (groups[k] = groups[k] || []).push(r);
    });
    let out = Object.entries(groups).map(([k, rs]) => ({ group: k, value: calc(rs), rows: rs.length }));
    out.sort((a, b) => (args.sort === 'asc' ? a.value - b.value : b.value - a.value));
    return { table: t.name, group_by: cols[gi], agg, value_column: vi >= 0 ? cols[vi] : null, results: out.slice(0, args.limit || 25), groups: out.length, matched: rows.length };
  }
  return { table: t.name, agg, value_column: vi >= 0 ? cols[vi] : null, result: calc(rows), matched: rows.length };
}

export function requireNotebook(nb) {
  if (!nb || !/^[0-9a-f-]{36}$/i.test(nb)) throw httpError('Notebook not found', 404);
}
