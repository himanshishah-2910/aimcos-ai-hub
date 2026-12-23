'use client';
import { useMemo, useState } from 'react';
import { useHub } from '@/components/Shell';
import { useFin, Stat, Modal, Field, Panel, Empty, FinChart, downloadExcel, printHtml, esc, fmt, TallyChip, PartySelect, MonthFilter, monthsOf, COLORS } from './common';
import { KIND_META, lineTotal, today, addDays, ym, dmy } from '@/lib/fincalc';
import { planEntry } from '@/lib/tally';
import { inWords } from '@/lib/hrcalc';
import { PartyModal } from './Parties';

const STATUS = {
  fin_sale: ['Unpaid', 'Paid'],
  fin_purchase: ['Unpaid', 'Paid'],
  fin_quote: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Converted'],
};
const STATUS_CLS = { Unpaid: 'fin-warn', Paid: 'fin-ok', Draft: 'fin-grey', Sent: 'fin-blue', Accepted: 'fin-ok', Rejected: 'fin-bad', Converted: 'fin-violet' };
const PARTY_TYPES = { fin_sale: ['Customer'], fin_quote: ['Customer'], fin_purchase: ['Supplier'] };

export function docHtml(kind, rec, ctx) {
  const d = rec.data;
  const st = ctx.settings;
  const p = ctx.partyById[d.party_id]?.data || {};
  const title = { fin_sale: 'INVOICE', fin_purchase: 'PURCHASE BILL (RECORD)', fin_quote: 'QUOTATION' }[kind];
  const total = lineTotal(d.items);
  const terms = d.terms || (kind === 'fin_quote' ? st.quote_terms : kind === 'fin_sale' ? st.invoice_terms : '');
  return `<div style="display:flex;justify-content:space-between;align-items:flex-start">
  <div><h1>${esc(st.company)}</h1><div class="sub">${esc(st.address)}${st.phone ? ' · ' + esc(st.phone) : ''}${st.email ? ' · ' + esc(st.email) : ''}</div></div>
  <div style="text-align:right"><div style="font-size:20px;font-weight:800;color:#1e3a8a">${title}</div><div><b>${esc(d.no)}</b></div><div>Date: ${dmy(d.date)}</div>
  ${kind === 'fin_sale' && d.due_date ? `<div>Due: ${dmy(d.due_date)}</div>` : ''}${kind === 'fin_quote' && d.valid_till ? `<div>Valid till: ${dmy(d.valid_till)}</div>` : ''}${kind === 'fin_purchase' && d.bill_no ? `<div>Supplier bill: ${esc(d.bill_no)}</div>` : ''}</div></div>
  <div class="bar"></div>
  <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-bottom:12px"><small style="color:#64748b">${kind === 'fin_purchase' ? 'Supplier' : 'Bill to'}</small><br><b style="font-size:14px">${esc(p.name || '')}</b><br>${esc(p.address || '')}${p.city ? ', ' + esc(p.city) : ''}${p.state ? ', ' + esc(p.state) : ''} ${esc(p.pincode || '')}<br>${p.phone ? 'Ph: ' + esc(p.phone) : ''} ${p.email ? ' · ' + esc(p.email) : ''}${p.pan ? '<br>PAN: ' + esc(p.pan) : ''}</div>
  <table><thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th>Unit</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
  ${(d.items || []).map((i, k) => `<tr><td>${k + 1}</td><td><b>${esc(i.name)}</b>${i.desc ? `<br><small>${esc(i.desc)}</small>` : ''}</td><td class="r">${Number(i.qty)}</td><td>${esc(i.unit || '')}</td><td class="r">${Number(i.rate).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td><td class="r">${(Number(i.qty) * Number(i.rate)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>`).join('')}
  <tr><td colspan="5" class="r"><b>Total</b></td><td class="r"><b>₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b></td></tr></tbody></table>
  <p><b>Amount in words:</b> ${esc(inWords(Math.round(total)))}</p>
  ${d.narration ? `<p><b>Note:</b> ${esc(d.narration)}</p>` : ''}
  ${terms ? `<h2>Terms</h2><p style="white-space:pre-wrap">${esc(terms)}</p>` : ''}
  <div style="display:flex;justify-content:flex-end;margin-top:40px"><div style="text-align:center"><div style="border-top:1px solid #94a3b8;width:200px;padding-top:4px">For ${esc(st.company)}<br><small>Authorised signatory</small></div></div></div>`;
}

export default function Docs({ kind, go }) {
  const ctx = useFin();
  const { toast } = useHub();
  const meta = KIND_META[kind];
  const rows = ctx.list(kind);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [status, setStatus] = useState('');
  const [tallyF, setTallyF] = useState('');
  const [edit, setEdit] = useState(null);
  const [sel, setSel] = useState({});
  const months = useMemo(() => monthsOf([rows]), [rows]);
  const isQuote = kind === 'fin_quote';

  const shown = rows.filter((r) => {
    const d = r.data;
    if (month && ym(d.date) !== month) return false;
    if (status && d.status !== status) return false;
    if (tallyF === 'pending' && d.tally?.status === 'exported') return false;
    if (tallyF === 'sent' && d.tally?.status !== 'exported') return false;
    if (q) {
      const s = `${d.no} ${ctx.partyName(d.party_id)} ${d.bill_no || ''} ${(d.items || []).map((i) => i.name).join(' ')} ${d.narration || ''}`.toLowerCase();
      if (!s.includes(q.toLowerCase())) return false;
    }
    return true;
  });
  const pending = rows.filter((r) => r.data.tally?.status !== 'exported');
  const cur = ym(today());
  const thisMonth = rows.filter((r) => ym(r.data.date) === cur);
  const sum = (l) => l.reduce((a, r) => a + lineTotal(r.data.items), 0);

  // charts
  const last6 = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 5 + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const byParty = {};
  rows.forEach((r) => (byParty[ctx.partyName(r.data.party_id)] = (byParty[ctx.partyName(r.data.party_id)] || 0) + lineTotal(r.data.items)));
  const topParties = Object.entries(byParty).sort((a, b) => b[1] - a[1]).slice(0, 6);

  const selected = shown.filter((r) => sel[r.id]);
  const toTally = (list, label) => ctx.exportToTally(list.map((rec) => ({ kind, rec })), label);

  const setStatusOf = async (r, s) => {
    await ctx.save(kind, { ...r.data, status: s, ...(s === 'Paid' ? { paid_on: today() } : {}) }, r.id);
    toast(`${r.data.no} marked ${s}`);
  };

  const convert = async (r) => {
    const st = ctx.settings;
    const no = ctx.nextNo('fin_sale');
    const sale = await ctx.save('fin_sale', { no, date: today(), due_date: addDays(today(), 15), party_id: r.data.party_id, items: r.data.items, narration: `Against quotation ${r.data.no}`, terms: st.invoice_terms, status: 'Unpaid', quote_id: r.id, total: lineTotal(r.data.items) });
    await ctx.save('fin_quote', { ...r.data, status: 'Converted', sale_id: sale.id, sale_no: no }, r.id);
    toast(`Sales invoice ${no} created from ${r.data.no}`);
    go?.('sales');
  };

  const excel = () =>
    downloadExcel(`${meta.label}_register`, [
      {
        name: meta.label,
        rows: shown.map((r) => ({
          Date: dmy(r.data.date),
          No: r.data.no,
          ...(kind === 'fin_purchase' ? { 'Supplier bill': r.data.bill_no || '' } : {}),
          Party: ctx.partyName(r.data.party_id),
          Items: (r.data.items || []).map((i) => `${i.name} ${i.qty}x${i.rate}`).join('; '),
          Amount: lineTotal(r.data.items),
          Status: r.data.status || '',
          ...(isQuote ? {} : { Tally: r.data.tally?.status === 'exported' ? 'Sent' : 'Pending' }),
        })),
      },
    ]);

  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon={meta.icon} label={`${meta.label} this month`} value={fmt(sum(thisMonth))} sub={`${thisMonth.length} ${isQuote ? 'quotations' : 'entries'}`} color={meta.color} />
        <Stat icon="📚" label="All time" value={fmt(sum(rows))} sub={`${rows.length} total`} color="#1e3a8a" />
        {isQuote ? (
          <>
            <Stat icon="⏳" label="Open quotations" value={rows.filter((r) => ['Draft', 'Sent'].includes(r.data.status)).length} sub={fmt(sum(rows.filter((r) => ['Draft', 'Sent'].includes(r.data.status))))} color="#d97706" />
            <Stat icon="✅" label="Converted to sales" value={rows.filter((r) => r.data.status === 'Converted').length} sub={`${rows.length ? Math.round((rows.filter((r) => r.data.status === 'Converted').length / rows.length) * 100) : 0}% win rate`} color="#16a34a" />
          </>
        ) : (
          <>
            <Stat icon={kind === 'fin_sale' ? '📥' : '📤'} label={kind === 'fin_sale' ? 'To receive' : 'To pay'} value={fmt(sum(rows.filter((r) => r.data.status !== 'Paid')))} sub={`${rows.filter((r) => r.data.status !== 'Paid').length} unpaid`} color="#d97706" />
            <Stat icon="🔗" label="Waiting for Tally" value={pending.length} sub={pending.length ? fmt(sum(pending)) : 'All sent'} color="#7c3aed" />
          </>
        )}
      </div>

      <div className="hr-grid-2 wide-left">
        <Panel title={`📈 ${meta.label} by month`}>
          <FinChart labels={last6.map((m) => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' }))} datasets={[{ label: meta.label, data: last6.map((m) => sum(rows.filter((r) => ym(r.data.date) === m))), color: meta.color }]} money height={220} />
        </Panel>
        <Panel title={`👥 Top ${kind === 'fin_purchase' ? 'suppliers' : 'customers'}`}>
          {topParties.length ? <FinChart type="doughnut" labels={topParties.map((t) => t[0])} datasets={[{ label: 'Amount', data: topParties.map((t) => t[1]) }]} height={220} money /> : <Empty text="No entries yet" />}
        </Panel>
      </div>

      <Panel
        title={`${meta.icon} ${meta.label} register`}
        right={
          <>
            {!isQuote && pending.length > 0 && (
              <button className="btn btn-green" onClick={() => toTally(pending, `${meta.label}_pending`)}>⬇ Tally XML of pending ({pending.length})</button>
            )}
            <button className="btn btn-primary" onClick={() => setEdit({})}>➕ New {meta.one.toLowerCase()}</button>
          </>
        }
      >
        <div className="row hr-filters" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input className="input" placeholder="🔍 Search no., party, item…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 280 }} />
          <MonthFilter value={month} onChange={setMonth} months={months} />
          <select className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All status</option>
            {STATUS[kind].map((s) => <option key={s}>{s}</option>)}
          </select>
          {!isQuote && (
            <select className="select" style={{ width: 'auto' }} value={tallyF} onChange={(e) => setTallyF(e.target.value)}>
              <option value="">Tally: all</option>
              <option value="pending">Pending for Tally</option>
              <option value="sent">Sent to Tally</option>
            </select>
          )}
          <button className="btn btn-ghost" onClick={excel}>⬇ Excel</button>
          {!isQuote && selected.length > 0 && <button className="btn btn-green" onClick={() => toTally(selected, `${meta.label}_selected`)}>⬇ Tally XML of selected ({selected.length})</button>}
        </div>
        {shown.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr>
                  {!isQuote && <th><input type="checkbox" checked={shown.length > 0 && shown.every((r) => sel[r.id])} onChange={(e) => setSel(e.target.checked ? Object.fromEntries(shown.map((r) => [r.id, true])) : {})} /></th>}
                  <th>Date</th>
                  <th>No.</th>
                  <th>{kind === 'fin_purchase' ? 'Supplier' : 'Customer'}</th>
                  {kind === 'fin_purchase' && <th>Supplier bill</th>}
                  <th>Items</th>
                  <th className="r">Amount</th>
                  <th>Status</th>
                  {!isQuote && <th>Tally</th>}
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    {!isQuote && <td><input type="checkbox" checked={!!sel[r.id]} onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} /></td>}
                    <td style={{ whiteSpace: 'nowrap' }}>{dmy(r.data.date)}</td>
                    <td><b>{r.data.no}</b></td>
                    <td>{ctx.partyName(r.data.party_id)}</td>
                    {kind === 'fin_purchase' && <td>{r.data.bill_no || '—'}</td>}
                    <td style={{ maxWidth: 280 }}><small>{(r.data.items || []).map((i) => i.name).join(', ')}</small></td>
                    <td className="r"><b>{fmt(lineTotal(r.data.items))}</b></td>
                    <td>
                      <select className={`fin-status ${STATUS_CLS[r.data.status] || ''}`} value={r.data.status || STATUS[kind][0]} onChange={(e) => setStatusOf(r, e.target.value)} disabled={r.data.status === 'Converted'}>
                        {STATUS[kind].map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    {!isQuote && <td><TallyChip rec={r} /></td>}
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" title="Edit" onClick={() => setEdit(r)}>✏️</button>
                      <button className="btn btn-ghost btn-sm" title="PDF" onClick={() => { try { printHtml(r.data.no, docHtml(kind, r, ctx)); } catch (e) { toast(e.message, 'error'); } }}>🖨</button>
                      {!isQuote && <button className="btn btn-ghost btn-sm" title="Tally XML" onClick={() => toTally([r], r.data.no)}>⬇ XML</button>}
                      {isQuote && r.data.status !== 'Converted' && <button className="btn btn-green btn-sm" onClick={() => convert(r)}>→ Convert to Sales</button>}
                      {isQuote && r.data.status === 'Converted' && <span className="chip fin-violet">{r.data.sale_no}</span>}
                      <button className="btn btn-ghost btn-sm" title="Delete" onClick={async () => { if (confirm(`Delete ${r.data.no}?`)) { await ctx.remove(kind, r.id); toast('Deleted'); } }}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="tot">
                  {!isQuote && <td></td>}
                  <td colSpan={kind === 'fin_purchase' ? 5 : 4}>{shown.length} entries</td>
                  <td className="r">{fmt(sum(shown))}</td>
                  <td colSpan={isQuote ? 2 : 3}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <Empty icon={meta.icon} text={rows.length ? 'Nothing matches these filters' : `No ${meta.label.toLowerCase()} yet`}>
            <button className="btn btn-primary" onClick={() => setEdit({})}>➕ New {meta.one.toLowerCase()}</button>
          </Empty>
        )}
      </Panel>

      {edit && <DocModal kind={kind} rec={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </div>
  );
}

function DocModal({ kind, rec, onClose }) {
  const ctx = useFin();
  const { toast } = useHub();
  const meta = KIND_META[kind];
  const st = ctx.settings;
  const blankItem = { product_id: '', name: '', desc: '', qty: 1, unit: 'Nos', rate: 0 };
  const [d, setD] = useState(
    () =>
      rec?.data || {
        no: ctx.nextNo(kind),
        date: today(),
        party_id: '',
        items: [{ ...blankItem }],
        narration: '',
        status: STATUS[kind][0],
        ...(kind === 'fin_sale' ? { due_date: addDays(today(), 15), terms: st.invoice_terms } : {}),
        ...(kind === 'fin_quote' ? { valid_till: addDays(today(), 15), terms: st.quote_terms } : {}),
        ...(kind === 'fin_purchase' ? { bill_no: '', ledger: st.purchase_ledger } : {}),
      }
  );
  const [newParty, setNewParty] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setD((p) => ({ ...p, [k]: v }));
  const setItem = (i, patch) => setD((p) => ({ ...p, items: p.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) }));
  const pickProduct = (i, id) => {
    const pr = ctx.productById[id];
    if (!pr) return setItem(i, { product_id: '' });
    setItem(i, { product_id: id, name: pr.data.name, unit: pr.data.unit || 'Nos', rate: kind === 'fin_purchase' ? Number(pr.data.purchase_rate || pr.data.rate || 0) : Number(pr.data.rate || 0), desc: pr.data.description || '' });
  };
  const total = lineTotal(d.items);
  const items = (d.items || []).filter((i) => i.name && Number(i.qty) > 0);

  const plan = useMemo(() => {
    if (kind === 'fin_quote' || !d.party_id || !items.length) return null;
    return planEntry(kind, { data: { ...d, items } }, ctx.xctx);
  }, [d, kind, ctx.xctx]); // eslint-disable-line

  const submit = async (thenXml) => {
    if (!d.party_id) return toast(`Select the ${kind === 'fin_purchase' ? 'supplier' : 'customer'}`, 'error');
    if (!items.length) return toast('Add at least one item with a name and quantity', 'error');
    if (!d.no) return toast('Number is required', 'error');
    const dup = ctx.list(kind).find((r) => r.data.no === d.no && r.id !== rec?.id);
    if (dup) return toast(`${d.no} already exists`, 'error');
    setBusy(true);
    try {
      const data = { ...d, items, total: lineTotal(items), ...(rec?.data.tally?.status === 'exported' && !thenXml ? { tally: { ...rec.data.tally, changed: true } } : {}) };
      const saved = await ctx.save(kind, data, rec?.id);
      toast(`${d.no} saved`);
      if (thenXml) await ctx.exportToTally([{ kind, rec: saved }], d.no);
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  return (
    <Modal
      wide
      width={kind === 'fin_quote' ? 1100 : 1340}
      title={`${meta.icon} ${rec ? 'Edit' : 'New'} ${meta.one.toLowerCase()} — ${d.no}`}
      onClose={onClose}
      footer={
        <>
          <b style={{ marginRight: 'auto', fontSize: '1.2rem' }}>Total {fmt(total)}</b>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => submit(false)}>💾 Save</button>
          {kind !== 'fin_quote' && <button className="btn btn-green" disabled={busy} onClick={() => submit(true)}>💾 Save & download Tally XML</button>}
        </>
      }
    >
      <div className={kind === 'fin_quote' ? '' : 'fin-doc-grid'}>
        <div>
          <div className="hr-form four">
            <Field label="Date *"><input type="date" className="input" value={d.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label={`${meta.one} no. *`}><input className="input" value={d.no} onChange={(e) => set('no', e.target.value)} /></Field>
            {kind === 'fin_sale' && <Field label="Due date"><input type="date" className="input" value={d.due_date || ''} onChange={(e) => set('due_date', e.target.value)} /></Field>}
            {kind === 'fin_quote' && <Field label="Valid till"><input type="date" className="input" value={d.valid_till || ''} onChange={(e) => set('valid_till', e.target.value)} /></Field>}
            {kind === 'fin_purchase' && <Field label="Supplier bill no."><input className="input" value={d.bill_no || ''} onChange={(e) => set('bill_no', e.target.value)} placeholder="e.g. OP/245" /></Field>}
            <Field label="Status">
              <select className="select" value={d.status} onChange={(e) => set('status', e.target.value)}>
                {STATUS[kind].map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label={`${kind === 'fin_purchase' ? 'Supplier' : 'Customer'} *`} span={kind === 'fin_purchase' ? 2 : 4}>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <PartySelect value={d.party_id} onChange={(v) => set('party_id', v)} types={PARTY_TYPES[kind]} placeholder={kind === 'fin_purchase' ? 'Select supplier' : 'Select customer'} />
                <button className="btn btn-ghost" style={{ whiteSpace: 'nowrap' }} onClick={() => setNewParty(true)}>➕ New</button>
              </div>
            </Field>
            {kind === 'fin_purchase' && (
              <Field label="Purchase ledger (Tally)" span={2}>
                <select className="select" value={d.ledger || st.purchase_ledger} onChange={(e) => set('ledger', e.target.value)}>
                  {st.purchase_ledgers.map((l) => <option key={l}>{l}</option>)}
                </select>
              </Field>
            )}
          </div>

          <div className="hr-table-wrap" style={{ marginBottom: 10 }}>
            <table className="hr-table compact fin-items">
              <thead>
                <tr><th>#</th><th style={{ width: '30%' }}>Product / service</th><th>Description</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 90 }}>Unit</th><th style={{ width: 130 }} className="r">Rate ₹</th><th className="r">Amount</th><th></th></tr>
              </thead>
              <tbody>
                {d.items.map((it, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>
                      <select className="select" value={it.product_id || ''} onChange={(e) => pickProduct(i, e.target.value)}>
                        <option value="">— type below or pick —</option>
                        {ctx.products.map((p) => <option key={p.id} value={p.id}>{p.data.name}</option>)}
                      </select>
                      <input className="input" style={{ marginTop: 4 }} placeholder="Item name" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                    </td>
                    <td><textarea className="textarea" rows={2} value={it.desc || ''} onChange={(e) => setItem(i, { desc: e.target.value })} /></td>
                    <td><input type="number" min="0" className="input" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} /></td>
                    <td><input className="input" value={it.unit || ''} onChange={(e) => setItem(i, { unit: e.target.value })} /></td>
                    <td><input type="number" min="0" className="input r" value={it.rate} onChange={(e) => setItem(i, { rate: e.target.value })} /></td>
                    <td className="r"><b>{fmt(Number(it.qty || 0) * Number(it.rate || 0))}</b></td>
                    <td><button className="btn btn-ghost btn-sm" disabled={d.items.length === 1} onClick={() => set('items', d.items.filter((_, k) => k !== i))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn btn-ghost" onClick={() => set('items', [...d.items, { ...blankItem }])}>➕ Add line</button>

          <div className="hr-form" style={{ marginTop: 12 }}>
            <Field label="Narration / note" span={kind === 'fin_purchase' ? 3 : 2}><textarea className="textarea" rows={2} value={d.narration || ''} onChange={(e) => set('narration', e.target.value)} placeholder="Goes into the Tally narration with the item details" /></Field>
            {kind !== 'fin_purchase' && <Field label="Terms (printed)"><textarea className="textarea" rows={2} value={d.terms || ''} onChange={(e) => set('terms', e.target.value)} /></Field>}
          </div>
        </div>

        {kind !== 'fin_quote' && (
          <div className="fin-plan">
            <h3>🔗 What goes to Tally</h3>
            {!plan ? (
              <p className="hint">Pick the party and add an item to see the ledgers and voucher.</p>
            ) : (
              <>
                {plan.ledgers.map((l, i) => (
                  <div className="fin-step" key={i}>
                    <span className="fin-n">{i + 1}</span>
                    <div>
                      <b>Ledger: {l.name}</b> {ctx.inTally(l.name) ? <span className="chip fin-ok">in Tally</span> : <span className="chip fin-warn">will be created</span>}
                      <br />
                      <small>Group: {l.group}{['Sundry Debtors', 'Sundry Creditors'].includes(l.group) ? ' · with address, phone, e-mail, PAN' : ''}</small>
                    </div>
                  </div>
                ))}
                <div className="fin-step">
                  <span className="fin-n">{plan.ledgers.length + 1}</span>
                  <div>
                    <b>{plan.voucher.type} voucher {plan.voucher.number}</b> · {fmt(total)}
                    {plan.voucher.entries.map((e, i) => (
                      <div key={i}><small>{e.dr ? 'Dr' : 'Cr'} {e.ledger} — {fmt(e.amount)}</small></div>
                    ))}
                  </div>
                </div>
                {st.edu_mode && !['01', '02', '31'].includes(String(d.date).slice(8, 10)) && (
                  <div className="hr-tip" style={{ marginTop: 8 }}>🎓 Tally Educational mode: the XML date becomes <b>{String(d.date).slice(0, 8)}01</b>; the real date is written in the narration.</div>
                )}
                {rec?.data.tally?.status === 'exported' && <div className="hr-ex" style={{ marginTop: 8 }}>Already sent to Tally on {dmy(rec.data.tally.at)}. Downloading again creates a second voucher — delete the old one in Tally first.</div>}
              </>
            )}
          </div>
        )}
      </div>
      {newParty && (
        <PartyModal
          defaultType={kind === 'fin_purchase' ? 'Supplier' : 'Customer'}
          onClose={() => setNewParty(false)}
          onSaved={(p) => {
            set('party_id', p.id);
            setNewParty(false);
          }}
        />
      )}
    </Modal>
  );
}
