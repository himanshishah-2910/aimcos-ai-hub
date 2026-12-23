'use client';
import { useMemo, useRef, useState } from 'react';
import { useHub } from '@/components/Shell';
import { useFin, Panel, FinChart, downloadExcel, printHtml, esc, tableHtml, fmt } from './common';
import { lineTotal, today, dmy } from '@/lib/fincalc';

const REPORTS = [
  ['pl', '💹', 'Profit & Loss summary'],
  ['monthly', '📅', 'Month-wise summary'],
  ['sales', '🧾', 'Sales register'],
  ['purchase', '🛒', 'Purchase register'],
  ['expense', '💸', 'Expenses by head'],
  ['outstanding', '📥', 'Party outstanding'],
  ['party', '👥', 'Party-wise sales'],
  ['product', '📦', 'Product-wise sales'],
  ['quotes', '📄', 'Quotation status'],
  ['tally', '🔗', 'Tally status'],
];

const fyStart = () => {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-04-01`;
};

export default function Reports() {
  const ctx = useFin();
  const { toast } = useHub();
  const [rep, setRep] = useState('pl');
  const [from, setFrom] = useState(fyStart());
  const [to, setTo] = useState(today());
  const [party, setParty] = useState('');
  const chartBox = useRef(null);
  const inRange = (r) => r.data.date >= from && r.data.date <= to && (!party || r.data.party_id === party);
  const S = ctx.sales.filter(inRange);
  const P = ctx.purchases.filter(inRange);
  const E = ctx.expenses.filter(inRange);
  const Q = ctx.quotes.filter(inRange);
  const amt = (r) => (r.data.items ? lineTotal(r.data.items) : Number(r.data.amount || 0));
  const sum = (l) => l.reduce((a, r) => a + amt(r), 0);

  const out = useMemo(() => {
    const months = [];
    for (let d = new Date(from.slice(0, 7) + '-01T00:00:00'); d <= new Date(to); d.setMonth(d.getMonth() + 1)) months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    const mLabel = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const byM = (l, m) => sum(l.filter((r) => r.data.date.startsWith(m)));
    if (rep === 'pl') {
      const groups = {};
      E.forEach((r) => {
        const g = r.data.group || ctx.headGroup(r.data.head) || 'Indirect Expenses';
        (groups[g] ||= {})[r.data.head] = (groups[g][r.data.head] || 0) + amt(r);
      });
      const pl = {};
      P.forEach((r) => (pl[r.data.ledger || ctx.settings.purchase_ledger] = (pl[r.data.ledger || ctx.settings.purchase_ledger] || 0) + amt(r)));
      const sl = {};
      S.forEach((r) => (r.data.items || []).forEach((i) => { const l = ctx.productById[i.product_id]?.data.sales_ledger || ctx.settings.sales_ledger; sl[l] = (sl[l] || 0) + Number(i.qty) * Number(i.rate); }));
      const direct = Object.values(groups['Direct Expenses'] || {}).reduce((a, b) => a + b, 0);
      const indirect = Object.entries(groups).filter(([g]) => g !== 'Direct Expenses').flatMap(([, h]) => Object.values(h)).reduce((a, b) => a + b, 0);
      const gross = sum(S) - sum(P) - direct;
      const rows = [
        ...Object.entries(sl).map(([k, v]) => ({ Section: 'Sales Accounts', Ledger: k, Amount: v })),
        { Section: 'Total sales', Ledger: '', Amount: sum(S) },
        ...Object.entries(pl).map(([k, v]) => ({ Section: 'Purchase Accounts', Ledger: k, Amount: -v })),
        ...Object.entries(groups['Direct Expenses'] || {}).map(([k, v]) => ({ Section: 'Direct Expenses', Ledger: k, Amount: -v })),
        { Section: 'GROSS PROFIT', Ledger: '', Amount: gross },
        ...Object.entries(groups).filter(([g]) => g !== 'Direct Expenses').flatMap(([g, h]) => Object.entries(h).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ Section: g, Ledger: k, Amount: -v }))),
        { Section: 'NET PROFIT', Ledger: '', Amount: gross - indirect },
      ];
      return {
        kpis: [['Sales', fmt(sum(S))], ['Purchases', fmt(sum(P))], ['Direct exp.', fmt(direct)], ['Gross profit', fmt(gross)], ['Indirect exp.', fmt(indirect)], ['Net profit', fmt(gross - indirect)], ['Net margin', sum(S) ? Math.round(((gross - indirect) / sum(S)) * 100) + '%' : '—']],
        charts: [{ title: 'Where the money went', type: 'bar', labels: ['Sales', 'Purchases', 'Direct exp.', 'Indirect exp.', 'Net profit'], datasets: [{ label: '₹', data: [sum(S), sum(P), direct, indirect, gross - indirect], color: '#1e3a8a' }] }],
        rows,
        boldWhen: (r) => /TOTAL|PROFIT/i.test(r.Section),
      };
    }
    if (rep === 'monthly') {
      const rows = months.map((m) => ({ Month: mLabel(m), Sales: byM(S, m), Purchases: byM(P, m), Expenses: byM(E, m), Profit: byM(S, m) - byM(P, m) - byM(E, m), Invoices: S.filter((r) => r.data.date.startsWith(m)).length }));
      return {
        kpis: [['Months', months.length], ['Best month', rows.slice().sort((a, b) => b.Sales - a.Sales)[0]?.Month || '—'], ['Total profit', fmt(rows.reduce((a, r) => a + r.Profit, 0))]],
        charts: [{ title: 'Month-wise', type: 'bar', labels: rows.map((r) => r.Month), datasets: [{ label: 'Sales', data: rows.map((r) => r.Sales), color: '#16a34a' }, { label: 'Purchases', data: rows.map((r) => r.Purchases), color: '#2563eb' }, { label: 'Expenses', data: rows.map((r) => r.Expenses), color: '#dc2626' }] }, { title: 'Profit trend', type: 'line', labels: rows.map((r) => r.Month), datasets: [{ label: 'Profit', data: rows.map((r) => r.Profit), color: '#1e3a8a' }] }],
        rows,
      };
    }
    if (rep === 'sales' || rep === 'purchase') {
      const L = rep === 'sales' ? S : P;
      const rows = L.map((r) => ({ Date: dmy(r.data.date), No: r.data.no, ...(rep === 'purchase' ? { 'Supplier bill': r.data.bill_no || '' } : {}), Party: ctx.partyName(r.data.party_id), Items: (r.data.items || []).map((i) => i.name).join(', '), Amount: amt(r), Status: r.data.status, Tally: r.data.tally?.status === 'exported' ? 'Sent' : 'Pending' }));
      return {
        kpis: [['Entries', L.length], ['Total', fmt(sum(L))], ['Unpaid', fmt(sum(L.filter((r) => r.data.status !== 'Paid')))], ['Average', fmt(L.length ? sum(L) / L.length : 0)]],
        charts: [{ title: 'By month', type: 'bar', labels: months.map(mLabel), datasets: [{ label: rep === 'sales' ? 'Sales' : 'Purchases', data: months.map((m) => byM(L, m)), color: rep === 'sales' ? '#16a34a' : '#2563eb' }] }],
        rows,
      };
    }
    if (rep === 'expense') {
      const h = {};
      E.forEach((r) => {
        const x = (h[r.data.head] ||= { Head: r.data.head, Group: r.data.group || ctx.headGroup(r.data.head), Entries: 0, Amount: 0 });
        x.Entries++;
        x.Amount += amt(r);
      });
      const rows = Object.values(h).sort((a, b) => b.Amount - a.Amount).map((x) => ({ ...x, Share: sum(E) ? Math.round((x.Amount / sum(E)) * 100) + '%' : '' }));
      return {
        kpis: [['Total expenses', fmt(sum(E))], ['Heads used', rows.length], ['Cash', fmt(sum(E.filter((r) => r.data.mode === 'Cash')))], ['Bank', fmt(sum(E.filter((r) => r.data.mode === 'Bank')))], ['Credit', fmt(sum(E.filter((r) => r.data.mode === 'Credit')))]],
        charts: [{ title: 'By head', type: 'doughnut', labels: rows.slice(0, 10).map((r) => r.Head), datasets: [{ label: '₹', data: rows.slice(0, 10).map((r) => r.Amount) }] }, { title: 'By month', type: 'bar', labels: months.map(mLabel), datasets: [{ label: 'Expenses', data: months.map((m) => byM(E, m)), color: '#dc2626' }] }],
        rows,
      };
    }
    if (rep === 'outstanding') {
      const rows = ctx.parties
        .map((p) => {
          const s = ctx.sales.filter((r) => r.data.party_id === p.id && r.data.status !== 'Paid' && r.data.date <= to);
          const pu = ctx.purchases.filter((r) => r.data.party_id === p.id && r.data.status !== 'Paid' && r.data.date <= to);
          const e = ctx.expenses.filter((r) => r.data.party_id === p.id && r.data.mode === 'Credit' && r.data.status !== 'Paid' && r.data.date <= to);
          const old = s.length ? Math.max(...s.map((r) => Math.round((new Date(to) - new Date(r.data.date)) / 86400000))) : 0;
          return { Party: p.data.name, Type: p.data.type, Phone: p.data.phone || '', Receivable: sum(s), Payable: sum(pu) + sum(e), 'Unpaid bills': s.length + pu.length + e.length, 'Oldest (days)': old };
        })
        .filter((r) => r.Receivable || r.Payable)
        .sort((a, b) => b.Receivable - a.Receivable);
      return {
        kpis: [['To receive', fmt(rows.reduce((a, r) => a + r.Receivable, 0))], ['To pay', fmt(rows.reduce((a, r) => a + r.Payable, 0))], ['Parties', rows.length]],
        charts: [{ title: 'Receivable by party', type: 'bar', horizontal: true, labels: rows.filter((r) => r.Receivable).slice(0, 8).map((r) => r.Party), datasets: [{ label: 'Receivable', data: rows.filter((r) => r.Receivable).slice(0, 8).map((r) => r.Receivable), color: '#d97706' }] }],
        rows,
      };
    }
    if (rep === 'party') {
      const g = {};
      S.forEach((r) => {
        const x = (g[r.data.party_id] ||= { Party: ctx.partyName(r.data.party_id), Invoices: 0, Sales: 0, Received: 0, Pending: 0 });
        x.Invoices++;
        x.Sales += amt(r);
        if (r.data.status === 'Paid') x.Received += amt(r);
        else x.Pending += amt(r);
      });
      const rows = Object.values(g).sort((a, b) => b.Sales - a.Sales);
      return { kpis: [['Customers billed', rows.length], ['Sales', fmt(sum(S))], ['Top customer', rows[0]?.Party || '—']], charts: [{ title: 'Sales by customer', type: 'bar', horizontal: true, labels: rows.slice(0, 10).map((r) => r.Party), datasets: [{ label: 'Received', data: rows.slice(0, 10).map((r) => r.Received), color: '#16a34a' }, { label: 'Pending', data: rows.slice(0, 10).map((r) => r.Pending), color: '#d97706' }], stacked: true }], rows };
    }
    if (rep === 'product') {
      const g = {};
      S.forEach((r) => (r.data.items || []).forEach((i) => { const x = (g[i.name] ||= { Product: i.name, Qty: 0, Amount: 0, Invoices: 0 }); x.Qty += Number(i.qty); x.Amount += Number(i.qty) * Number(i.rate); x.Invoices++; }));
      const rows = Object.values(g).sort((a, b) => b.Amount - a.Amount);
      return { kpis: [['Products sold', rows.length], ['Sales', fmt(sum(S))], ['Best seller', rows[0]?.Product || '—']], charts: [{ title: 'Sales by product', type: 'doughnut', labels: rows.slice(0, 8).map((r) => r.Product), datasets: [{ label: '₹', data: rows.slice(0, 8).map((r) => r.Amount) }] }], rows };
    }
    if (rep === 'quotes') {
      const st = ['Draft', 'Sent', 'Accepted', 'Rejected', 'Converted'];
      const rows = Q.map((r) => ({ Date: dmy(r.data.date), No: r.data.no, Customer: ctx.partyName(r.data.party_id), Amount: amt(r), Status: r.data.status, 'Valid till': dmy(r.data.valid_till), Invoice: r.data.sale_no || '' }));
      const conv = Q.filter((r) => r.data.status === 'Converted').length;
      return { kpis: [['Quotations', Q.length], ['Value', fmt(sum(Q))], ['Converted', conv], ['Win rate', Q.length ? Math.round((conv / Q.length) * 100) + '%' : '—']], charts: [{ title: 'By status', type: 'doughnut', labels: st, datasets: [{ label: 'Count', data: st.map((s) => Q.filter((r) => r.data.status === s).length) }] }], rows };
    }
    // tally
    const all = [...S.map((r) => ['Sales', r]), ...P.map((r) => ['Purchase', r]), ...E.map((r) => ['Expense', r])];
    const rows = all.map(([t, r]) => ({ Type: t, Date: dmy(r.data.date), No: r.data.no, 'Party / head': t === 'Expense' ? r.data.head : ctx.partyName(r.data.party_id), Amount: amt(r), Tally: r.data.tally?.status === 'exported' ? 'Sent' : 'Pending', 'Sent on': r.data.tally?.at ? dmy(r.data.tally.at.slice(0, 10)) : '' }));
    const sent = rows.filter((r) => r.Tally === 'Sent').length;
    return { kpis: [['Entries', rows.length], ['Sent', sent], ['Pending', rows.length - sent]], charts: [{ title: 'Sent vs pending', type: 'doughnut', labels: ['Sent', 'Pending'], datasets: [{ label: 'Entries', data: [sent, rows.length - sent] }] }], rows };
  }, [rep, from, to, party, ctx]); // eslint-disable-line

  const title = REPORTS.find((r) => r[0] === rep)[2];
  const sub = `${dmy(from)} to ${dmy(to)}${party ? ' · ' + ctx.partyName(party) : ''}`;
  const pdf = () => {
    const imgs = [...(chartBox.current?.querySelectorAll('canvas') || [])].map((c) => `<img src="${c.toDataURL('image/png')}" style="max-height:260px">`).join('');
    try {
      printHtml(title, `<h1>${esc(ctx.settings.company)} — ${esc(title)}</h1><div class="sub">${esc(sub)}</div><div class="bar"></div><div class="kpis">${out.kpis.map(([k, v]) => `<div class="kpi"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>${imgs}${tableHtml(out.rows)}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div className="hr-split">
      <div className="card hr-side">
        <div className="hr-side-h">📑 Reports</div>
        {REPORTS.map(([k, i, l]) => (
          <button key={k} className={`hr-side-item ${rep === k ? 'on' : ''}`} onClick={() => setRep(k)}><b>{i} {l}</b></button>
        ))}
      </div>
      <Panel title={title} right={<><button className="btn btn-ghost" onClick={() => downloadExcel(title.replace(/\W+/g, '_'), [{ name: title, rows: out.rows }])}>⬇ Excel</button><button className="btn btn-primary" onClick={pdf}>🖨 PDF</button></>}>
        <div className="row hr-filters" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>From</span><input type="date" className="input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <span>To</span><input type="date" className="input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
          <select className="select" style={{ width: 'auto' }} value={party} onChange={(e) => setParty(e.target.value)}>
            <option value="">All parties</option>
            {ctx.parties.map((p) => <option key={p.id} value={p.id}>{p.data.name}</option>)}
          </select>
          {[['This month', () => { const t = today(); setFrom(t.slice(0, 8) + '01'); setTo(t); }], ['This FY', () => { setFrom(fyStart()); setTo(today()); }], ['Last 3 months', () => { const d = new Date(); d.setMonth(d.getMonth() - 2); d.setDate(1); setFrom(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); setTo(today()); }]].map(([l, fn]) => (
            <button key={l} className="btn btn-ghost btn-sm" onClick={fn}>{l}</button>
          ))}
        </div>
        <div className="hr-rkpis">{out.kpis.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
        <div ref={chartBox} className={out.charts.length > 1 ? 'hr-grid-2' : ''}>
          {out.charts.map((c, i) => (
            <div key={i} className="hr-rchart"><b>{c.title}</b><FinChart type={c.type} labels={c.labels} datasets={c.datasets} horizontal={c.horizontal} stacked={c.stacked} money={c.type !== 'doughnut' || rep !== 'quotes'} height={240} /></div>
          ))}
        </div>
        <div className="hr-table-wrap">
          <table className="hr-table compact">
            <thead><tr>{Object.keys(out.rows[0] || { Info: 1 }).map((c) => <th key={c} className={typeof out.rows[0]?.[c] === 'number' ? 'r' : ''}>{c}</th>)}</tr></thead>
            <tbody>
              {out.rows.map((r, i) => (
                <tr key={i} className={out.boldWhen?.(r) ? 'tot' : ''}>
                  {Object.entries(r).map(([k, v]) => <td key={k} className={typeof v === 'number' ? 'r' : ''}>{typeof v === 'number' && !['Entries', 'Invoices', 'Qty', 'Unpaid bills', 'Oldest (days)'].includes(k) ? fmt(v) : v}</td>)}
                </tr>
              ))}
              {!out.rows.length && <tr><td>No data in this range</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
