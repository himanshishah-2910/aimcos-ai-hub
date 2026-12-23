'use client';
import { useMemo, useState } from 'react';
import { useHub } from '@/components/Shell';
import { useFin, Stat, Modal, Field, Panel, Empty, FinChart, downloadExcel, fmt, TallyChip, PartySelect, MonthFilter, monthsOf } from './common';
import { today, ym, dmy } from '@/lib/fincalc';
import { planEntry } from '@/lib/tally';
import { PartyModal } from './Parties';

export default function Expense() {
  const ctx = useFin();
  const { toast } = useHub();
  const rows = ctx.expenses;
  const [month, setMonth] = useState('');
  const [head, setHead] = useState('');
  const [tallyF, setTallyF] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [sel, setSel] = useState({});
  const months = useMemo(() => monthsOf([rows]), [rows]);
  const cur = ym(today());
  const amt = (r) => Number(r.data.amount || 0);
  const sum = (l) => l.reduce((a, r) => a + amt(r), 0);
  const shown = rows.filter((r) => (!month || ym(r.data.date) === month) && (!head || r.data.head === head) && (!tallyF || (tallyF === 'sent') === (r.data.tally?.status === 'exported')) && (!q || `${r.data.no} ${r.data.head} ${r.data.narration} ${ctx.partyName(r.data.party_id)}`.toLowerCase().includes(q.toLowerCase())));
  const pending = rows.filter((r) => r.data.tally?.status !== 'exported');
  const scope = month ? rows.filter((r) => ym(r.data.date) === month) : rows.filter((r) => ym(r.data.date) === cur);
  const byHead = {};
  scope.forEach((r) => (byHead[r.data.head] = (byHead[r.data.head] || 0) + amt(r)));
  const heads = Object.entries(byHead).sort((a, b) => b[1] - a[1]);
  const last6 = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 5 + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const groups = ['Indirect Expenses', 'Direct Expenses'];
  const selected = shown.filter((r) => sel[r.id]);
  const toTally = (list, label) => ctx.exportToTally(list.map((rec) => ({ kind: 'fin_expense', rec })), label);

  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="💸" label="Expenses this month" value={fmt(sum(rows.filter((r) => ym(r.data.date) === cur)))} sub={`${rows.filter((r) => ym(r.data.date) === cur).length} entries`} color="#dc2626" />
        <Stat icon="🏷" label="Biggest head (this month)" value={heads[0]?.[0] || '—'} sub={heads[0] ? fmt(heads[0][1]) : ''} color="#d97706" />
        <Stat icon="📤" label="Unpaid credit bills" value={fmt(sum(rows.filter((r) => r.data.mode === 'Credit' && r.data.status !== 'Paid')))} color="#2563eb" />
        <Stat icon="🔗" label="Waiting for Tally" value={pending.length} sub={pending.length ? fmt(sum(pending)) : 'All sent'} color="#7c3aed" />
      </div>
      <div className="hr-grid-2 wide-left">
        <Panel title="📈 Expenses by month (Direct vs Indirect)">
          <FinChart labels={last6.map((m) => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' }))} datasets={groups.map((g, i) => ({ label: g, data: last6.map((m) => sum(rows.filter((r) => ym(r.data.date) === m && (r.data.group || ctx.headGroup(r.data.head)) === g))), color: i ? '#d97706' : '#dc2626' }))} stacked money height={230} />
        </Panel>
        <Panel title={`🏷 By head — ${month ? new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long' }) : 'this month'}`}>
          {heads.length ? <FinChart type="doughnut" labels={heads.slice(0, 8).map((h) => h[0])} datasets={[{ label: 'Amount', data: heads.slice(0, 8).map((h) => h[1]) }]} money height={230} /> : <Empty text="No expenses" />}
        </Panel>
      </div>
      <Panel
        title="💸 Expense register"
        right={
          <>
            {pending.length > 0 && <button className="btn btn-green" onClick={() => toTally(pending, 'Expenses_pending')}>⬇ Tally XML of pending ({pending.length})</button>}
            <button className="btn btn-primary" onClick={() => setEdit({})}>➕ New expense</button>
          </>
        }
      >
        <div className="row hr-filters" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input className="input" placeholder="🔍 Search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} />
          <MonthFilter value={month} onChange={setMonth} months={months} />
          <select className="select" style={{ width: 'auto' }} value={head} onChange={(e) => setHead(e.target.value)}>
            <option value="">All heads</option>
            {ctx.settings.heads.map((h) => <option key={h.name}>{h.name}</option>)}
          </select>
          <select className="select" style={{ width: 'auto' }} value={tallyF} onChange={(e) => setTallyF(e.target.value)}>
            <option value="">Tally: all</option>
            <option value="pending">Pending for Tally</option>
            <option value="sent">Sent to Tally</option>
          </select>
          <button className="btn btn-ghost" onClick={() => downloadExcel('Expense_register', [{ name: 'Expenses', rows: shown.map((r) => ({ Date: dmy(r.data.date), No: r.data.no, Head: r.data.head, Group: r.data.group || ctx.headGroup(r.data.head), Mode: r.data.mode, 'Paid to': ctx.partyName(r.data.party_id), Bill: r.data.bill_no || '', Amount: amt(r), Narration: r.data.narration || '', Tally: r.data.tally?.status === 'exported' ? 'Sent' : 'Pending' })) }])}>⬇ Excel</button>
          {selected.length > 0 && <button className="btn btn-green" onClick={() => toTally(selected, 'Expenses_selected')}>⬇ Tally XML of selected ({selected.length})</button>}
        </div>
        {shown.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr>
                  <th><input type="checkbox" checked={shown.every((r) => sel[r.id])} onChange={(e) => setSel(e.target.checked ? Object.fromEntries(shown.map((r) => [r.id, true])) : {})} /></th>
                  <th>Date</th><th>No.</th><th>Expense head (Tally ledger)</th><th>Tally group</th><th>Paid by / to</th><th className="r">Amount</th><th>Tally</th><th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td><input type="checkbox" checked={!!sel[r.id]} onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{dmy(r.data.date)}</td>
                    <td><b>{r.data.no}</b></td>
                    <td>{r.data.head} {!ctx.inTally(r.data.head) && <span className="chip fin-warn">new ledger</span>}<br /><small>{r.data.narration}</small></td>
                    <td><small>{r.data.group || ctx.headGroup(r.data.head)}</small></td>
                    <td>
                      <small>
                        {r.data.mode === 'Credit' ? <>Credit → <b>{ctx.partyName(r.data.party_id)}</b> <span className={`chip ${r.data.status === 'Paid' ? 'fin-ok' : 'fin-warn'}`}>{r.data.status || 'Unpaid'}</span></> : <>{r.data.mode === 'Bank' ? r.data.bank || ctx.settings.bank_ledger : 'Cash'}{r.data.party_id ? ` → ${ctx.partyName(r.data.party_id)}` : ''}</>}
                      </small>
                    </td>
                    <td className="r"><b>{fmt(amt(r))}</b></td>
                    <td><TallyChip rec={r} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setEdit(r)}>✏️</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => toTally([r], r.data.no)}>⬇ XML</button>
                      {r.data.mode === 'Credit' && r.data.status !== 'Paid' && <button className="btn btn-ghost btn-sm" onClick={() => ctx.save('fin_expense', { ...r.data, status: 'Paid', paid_on: today() }, r.id)}>✓ Paid</button>}
                      <button className="btn btn-ghost btn-sm" onClick={async () => { if (confirm(`Delete ${r.data.no}?`)) await ctx.remove('fin_expense', r.id); }}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="tot"><td></td><td colSpan={5}>{shown.length} entries</td><td className="r">{fmt(sum(shown))}</td><td colSpan={2}></td></tr></tfoot>
            </table>
          </div>
        ) : (
          <Empty icon="💸" text="No expenses match" />
        )}
      </Panel>
      {edit && <ExpenseModal rec={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ExpenseModal({ rec, onClose }) {
  const ctx = useFin();
  const { toast } = useHub();
  const st = ctx.settings;
  const [d, setD] = useState(rec?.data || { no: ctx.nextNo('fin_expense'), date: today(), head: st.heads[0]?.name || '', group: st.heads[0]?.group || 'Indirect Expenses', mode: 'Bank', bank: st.bank_ledger, party_id: '', bill_no: '', amount: '', narration: '', status: 'Paid' });
  const [newHead, setNewHead] = useState(false);
  const [nh, setNh] = useState({ name: '', group: 'Indirect Expenses' });
  const [newParty, setNewParty] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setD((p) => ({ ...p, [k]: v }));
  const plan = useMemo(() => (d.head && Number(d.amount) > 0 && (d.mode !== 'Credit' || d.party_id) ? planEntry('fin_expense', { data: { ...d, amount: Number(d.amount) } }, ctx.xctx) : null), [d, ctx.xctx]);

  const addHead = async () => {
    const name = nh.name.trim();
    if (!name) return;
    if (st.heads.some((h) => h.name.toLowerCase() === name.toLowerCase())) return toast('Head already exists', 'error');
    await ctx.save('fin_settings', { ...(ctx.settingsRec?.data || {}), ...st, heads: [...st.heads, { name, group: nh.group }] }, ctx.settingsRec?.id);
    setD((p) => ({ ...p, head: name, group: nh.group }));
    setNewHead(false);
    toast(`Head "${name}" added under ${nh.group}`);
  };

  const submit = async (thenXml) => {
    if (!d.head) return toast('Choose the expense head', 'error');
    if (!(Number(d.amount) > 0)) return toast('Enter the amount', 'error');
    if (d.mode === 'Credit' && !d.party_id) return toast('Credit expense needs the supplier', 'error');
    setBusy(true);
    try {
      const data = { ...d, amount: Number(d.amount), group: ctx.headGroup(d.head) || d.group, status: d.mode === 'Credit' ? d.status : 'Paid' };
      const saved = await ctx.save('fin_expense', data, rec?.id);
      toast(`${d.no} saved`);
      if (thenXml) await ctx.exportToTally([{ kind: 'fin_expense', rec: saved }], d.no);
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  return (
    <Modal
      wide
      title={`💸 ${rec ? 'Edit' : 'New'} expense — ${d.no}`}
      onClose={onClose}
      footer={
        <>
          <b style={{ marginRight: 'auto', fontSize: '1.2rem' }}>{fmt(d.amount)}</b>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => submit(false)}>💾 Save</button>
          <button className="btn btn-green" disabled={busy} onClick={() => submit(true)}>💾 Save & download Tally XML</button>
        </>
      }
    >
      <div className="fin-doc-grid">
        <div>
          <div className="hr-form">
            <Field label="Date *"><input type="date" className="input" value={d.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="Expense no."><input className="input" value={d.no} onChange={(e) => set('no', e.target.value)} /></Field>
            <Field label="Amount ₹ *"><input type="number" className="input" value={d.amount} onChange={(e) => set('amount', e.target.value)} autoFocus /></Field>
            <Field label="Expense head (Tally ledger) *" span={2}>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <select className="select" value={d.head} onChange={(e) => { const h = st.heads.find((x) => x.name === e.target.value); setD((p) => ({ ...p, head: e.target.value, group: h?.group || p.group })); }}>
                  {['Indirect Expenses', 'Direct Expenses'].map((g) => (
                    <optgroup key={g} label={g}>
                      {st.heads.filter((h) => h.group === g).map((h) => <option key={h.name}>{h.name}</option>)}
                    </optgroup>
                  ))}
                  {st.heads.filter((h) => !['Indirect Expenses', 'Direct Expenses'].includes(h.group)).map((h) => <option key={h.name}>{h.name}</option>)}
                </select>
                <button className="btn btn-ghost" style={{ whiteSpace: 'nowrap' }} onClick={() => setNewHead(!newHead)}>➕ Head</button>
              </div>
            </Field>
            <Field label="Tally group"><input className="input" value={ctx.headGroup(d.head) || d.group} readOnly /></Field>
            {newHead && (
              <div className="fin-newhead" style={{ gridColumn: 'span 3' }}>
                <input className="input" placeholder="New head name, e.g. Website Hosting" value={nh.name} onChange={(e) => setNh({ ...nh, name: e.target.value })} />
                <select className="select" value={nh.group} onChange={(e) => setNh({ ...nh, group: e.target.value })}>
                  <option>Indirect Expenses</option>
                  <option>Direct Expenses</option>
                </select>
                <button className="btn btn-primary" onClick={addHead}>Add</button>
              </div>
            )}
            <Field label="Paid by">
              <select className="select" value={d.mode} onChange={(e) => set('mode', e.target.value)}>
                <option value="Bank">Bank</option>
                <option value="Cash">Cash</option>
                <option value="Credit">Credit (bill to pay later)</option>
              </select>
            </Field>
            {d.mode === 'Bank' && (
              <Field label="Bank ledger">
                <select className="select" value={d.bank || st.bank_ledger} onChange={(e) => set('bank', e.target.value)}>
                  {st.banks.map((b) => <option key={b}>{b}</option>)}
                </select>
              </Field>
            )}
            <Field label={d.mode === 'Credit' ? 'Supplier *' : 'Paid to (optional)'} span={d.mode === 'Bank' ? 1 : 2}>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <PartySelect value={d.party_id} onChange={(v) => set('party_id', v)} types={['Supplier']} placeholder="Select supplier" />
                <button className="btn btn-ghost" onClick={() => setNewParty(true)}>➕</button>
              </div>
            </Field>
            <Field label="Bill / receipt no."><input className="input" value={d.bill_no} onChange={(e) => set('bill_no', e.target.value)} /></Field>
            {d.mode === 'Credit' && (
              <Field label="Payment status">
                <select className="select" value={d.status} onChange={(e) => set('status', e.target.value)}><option>Unpaid</option><option>Paid</option></select>
              </Field>
            )}
            <Field label="Narration" span={d.mode === 'Credit' ? 1 : 2}><input className="input" value={d.narration} onChange={(e) => set('narration', e.target.value)} placeholder="e.g. December office rent" /></Field>
          </div>
        </div>
        <div className="fin-plan">
          <h3>🔗 What goes to Tally</h3>
          {!plan ? (
            <p className="hint">Fill the head and amount{d.mode === 'Credit' ? ' and supplier' : ''}.</p>
          ) : (
            <>
              {plan.ledgers.map((l, i) => (
                <div className="fin-step" key={i}>
                  <span className="fin-n">{i + 1}</span>
                  <div><b>Ledger: {l.name}</b> {ctx.inTally(l.name) ? <span className="chip fin-ok">in Tally</span> : <span className="chip fin-warn">will be created</span>}<br /><small>Group: {l.group}</small></div>
                </div>
              ))}
              <div className="fin-step">
                <span className="fin-n">{plan.ledgers.length + 1}</span>
                <div>
                  <b>{plan.voucher.type} voucher {plan.voucher.number}</b>
                  {plan.voucher.entries.map((e, i) => <div key={i}><small>{e.dr ? 'Dr' : 'Cr'} {e.ledger} — {fmt(e.amount)}</small></div>)}
                </div>
              </div>
              <p className="hint">{d.mode === 'Credit' ? 'Credit bill → Journal voucher (supplier is credited, pay later).' : 'Paid now → Payment voucher.'}</p>
              {st.edu_mode && !['01', '02', '31'].includes(String(d.date).slice(8, 10)) && <div className="hr-tip">🎓 Educational mode: XML date becomes the 1st of the month; real date goes in narration.</div>}
            </>
          )}
        </div>
      </div>
      {newParty && <PartyModal defaultType="Supplier" onClose={() => setNewParty(false)} onSaved={(p) => { set('party_id', p.id); setNewParty(false); }} />}
    </Modal>
  );
}
