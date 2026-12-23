'use client';
import { useState } from 'react';
import { useHub } from '@/components/Shell';
import { useFin, Stat, Modal, Field, Panel, Empty, FinChart, downloadExcel, fmt } from './common';
import { lineTotal, dmy } from '@/lib/fincalc';

const STATES = ['Gujarat', 'Maharashtra', 'Rajasthan', 'Madhya Pradesh', 'Delhi', 'Karnataka', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'West Bengal', 'Haryana', 'Punjab', 'Kerala', 'Andhra Pradesh', 'Bihar', 'Goa', 'Other'];
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function PartyModal({ rec, defaultType = 'Customer', onClose, onSaved }) {
  const { save, parties, inTally } = useFin();
  const { toast } = useHub();
  const [d, setD] = useState(rec?.data || { name: '', type: defaultType, contact: '', phone: '', email: '', address: '', city: 'Vadodara', state: 'Gujarat', pincode: '', pan: '', credit_days: 15, notes: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setD((p) => ({ ...p, [k]: v }));
  const submit = async () => {
    const name = d.name.trim();
    if (!name) return toast('Name is required', 'error');
    if (parties.some((p) => p.data.name.trim().toLowerCase() === name.toLowerCase() && p.id !== rec?.id)) return toast('A party with this name already exists', 'error');
    if (d.pan && !PAN_RE.test(d.pan)) return toast('PAN looks wrong (e.g. ABCDE1234F)', 'error');
    if (rec && rec.data.name !== name && inTally(rec.data.name)) {
      if (!confirm(`"${rec.data.name}" is already in Tally. Renaming here will create a NEW ledger "${name}" in Tally on the next export. Continue?`)) return;
    }
    setBusy(true);
    try {
      const p = await save('fin_party', { ...d, name }, rec?.id);
      toast(`${name} saved`);
      onSaved?.(p);
      if (!onSaved) onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };
  return (
    <Modal
      title={rec ? `Edit ${rec.data.name}` : 'New client / supplier'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={submit}>💾 Save</button>
        </>
      }
    >
      <div className="hr-form">
        <Field label="Name (= Tally ledger name) *" span={2}><input className="input" value={d.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
        <Field label="Type">
          <select className="select" value={d.type} onChange={(e) => set('type', e.target.value)}>
            <option>Customer</option>
            <option>Supplier</option>
            <option>Both</option>
          </select>
        </Field>
        <Field label="Contact person"><input className="input" value={d.contact} onChange={(e) => set('contact', e.target.value)} /></Field>
        <Field label="Phone"><input className="input" value={d.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="E-mail"><input className="input" type="email" value={d.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Address" span={3}><textarea className="textarea" rows={2} value={d.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="City"><input className="input" value={d.city} onChange={(e) => set('city', e.target.value)} /></Field>
        <Field label="State">
          <select className="select" value={d.state} onChange={(e) => set('state', e.target.value)}>
            {STATES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Pincode"><input className="input" value={d.pincode} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} /></Field>
        <Field label="PAN"><input className="input" value={d.pan} onChange={(e) => set('pan', e.target.value.toUpperCase())} placeholder="ABCDE1234F" /></Field>
        <Field label="Credit days"><input type="number" className="input" value={d.credit_days} onChange={(e) => set('credit_days', e.target.value)} /></Field>
        <Field label="Notes"><input className="input" value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      <p className="hint">
        In Tally this ledger goes under <b>{d.type === 'Supplier' ? 'Sundry Creditors' : d.type === 'Both' ? 'Sundry Debtors (sales) / Sundry Creditors (purchase)' : 'Sundry Debtors'}</b>, with address, state, pincode, phone, e-mail and PAN filled in.
      </p>
    </Modal>
  );
}

export default function Parties() {
  const ctx = useFin();
  const { toast } = useHub();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [edit, setEdit] = useState(null);
  const [view, setView] = useState(null);

  const stats = (id) => {
    const s = ctx.sales.filter((r) => r.data.party_id === id);
    const p = ctx.purchases.filter((r) => r.data.party_id === id);
    const e = ctx.expenses.filter((r) => r.data.party_id === id && r.data.mode === 'Credit');
    return {
      sales: s.reduce((a, r) => a + lineTotal(r.data.items), 0),
      receivable: s.filter((r) => r.data.status !== 'Paid').reduce((a, r) => a + lineTotal(r.data.items), 0),
      purchase: p.reduce((a, r) => a + lineTotal(r.data.items), 0) + e.reduce((a, r) => a + Number(r.data.amount || 0), 0),
      payable: p.filter((r) => r.data.status !== 'Paid').reduce((a, r) => a + lineTotal(r.data.items), 0) + e.filter((r) => r.data.status !== 'Paid').reduce((a, r) => a + Number(r.data.amount || 0), 0),
      count: s.length + p.length + e.length,
    };
  };
  const all = ctx.parties.map((p) => ({ p, s: stats(p.id) }));
  const shown = all.filter(({ p }) => (!type || p.data.type === type || (type !== 'Both' && p.data.type === 'Both')) && (!q || `${p.data.name} ${p.data.city} ${p.data.phone} ${p.data.contact}`.toLowerCase().includes(q.toLowerCase())));
  const recv = all.filter((x) => x.s.receivable > 0).sort((a, b) => b.s.receivable - a.s.receivable).slice(0, 6);
  const pay = all.filter((x) => x.s.payable > 0).sort((a, b) => b.s.payable - a.s.payable).slice(0, 6);

  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="👥" label="Customers" value={ctx.parties.filter((p) => p.data.type !== 'Supplier').length} color="#16a34a" />
        <Stat icon="🏭" label="Suppliers" value={ctx.parties.filter((p) => p.data.type !== 'Customer').length} color="#2563eb" />
        <Stat icon="📥" label="Total receivable" value={fmt(all.reduce((a, x) => a + x.s.receivable, 0))} color="#d97706" />
        <Stat icon="🆕" label="Not yet in Tally" value={ctx.parties.filter((p) => !ctx.inTally(p.data.name)).length} sub="ledger created on next XML" color="#7c3aed" />
      </div>
      <div className="hr-grid-2">
        <Panel title="📥 Who owes us (receivable)">{recv.length ? <FinChart labels={recv.map((x) => x.p.data.name)} datasets={[{ label: 'Receivable', data: recv.map((x) => x.s.receivable), color: '#d97706' }]} horizontal money height={220} /> : <Empty text="Nothing outstanding 🎉" />}</Panel>
        <Panel title="📤 Whom we owe (payable)">{pay.length ? <FinChart labels={pay.map((x) => x.p.data.name)} datasets={[{ label: 'Payable', data: pay.map((x) => x.s.payable), color: '#2563eb' }]} horizontal money height={220} /> : <Empty text="Nothing to pay 🎉" />}</Panel>
      </div>
      <Panel
        title="👥 Client & supplier master"
        right={
          <>
            <button className="btn btn-ghost" onClick={() => downloadExcel('Parties', [{ name: 'Parties', rows: all.map(({ p, s }) => ({ Name: p.data.name, Type: p.data.type, Contact: p.data.contact, Phone: p.data.phone, Email: p.data.email, Address: p.data.address, City: p.data.city, State: p.data.state, Pincode: p.data.pincode, PAN: p.data.pan, Sales: s.sales, Receivable: s.receivable, Purchases: s.purchase, Payable: s.payable, 'In Tally': ctx.inTally(p.data.name) ? 'Yes' : 'No' })) }])}>⬇ Excel</button>
            <button className="btn btn-primary" onClick={() => setEdit({})}>➕ New party</button>
          </>
        }
      >
        <div className="row hr-filters" style={{ gap: 8 }}>
          <input className="input" placeholder="🔍 Search name, city, phone…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
          <select className="select" style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            <option>Customer</option>
            <option>Supplier</option>
            <option>Both</option>
          </select>
        </div>
        {shown.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Name</th><th>Type</th><th>Contact</th><th>City</th><th className="r">Sales</th><th className="r">Receivable</th><th className="r">Purchases</th><th className="r">Payable</th><th>Tally ledger</th><th></th></tr></thead>
              <tbody>
                {shown.map(({ p, s }) => (
                  <tr key={p.id}>
                    <td><b style={{ cursor: 'pointer', color: '#1e3a8a' }} onClick={() => setView(p)}>{p.data.name}</b></td>
                    <td><span className={`chip ${p.data.type === 'Supplier' ? 'fin-blue' : p.data.type === 'Both' ? 'fin-violet' : 'fin-ok'}`}>{p.data.type}</span></td>
                    <td><small>{p.data.contact}<br />{p.data.phone}</small></td>
                    <td>{p.data.city}</td>
                    <td className="r">{s.sales ? fmt(s.sales) : '—'}</td>
                    <td className="r">{s.receivable ? <b className="txt-warn">{fmt(s.receivable)}</b> : '—'}</td>
                    <td className="r">{s.purchase ? fmt(s.purchase) : '—'}</td>
                    <td className="r">{s.payable ? <b className="txt-bad">{fmt(s.payable)}</b> : '—'}</td>
                    <td>{ctx.inTally(p.data.name) ? <span className="chip fin-ok">✓ In Tally</span> : <span className="chip fin-warn">Will be created</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setView(p)}>📒</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setEdit(p)}>✏️</button>
                      <button className="btn btn-ghost btn-sm" onClick={async () => { if (s.count) return toast('This party has entries — it cannot be deleted', 'error'); if (confirm(`Delete ${p.data.name}?`)) await ctx.remove('fin_party', p.id); }}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="👥" text="No parties match" />
        )}
      </Panel>
      {edit && <PartyModal rec={edit.id ? edit : null} onClose={() => setEdit(null)} />}
      {view && <PartyLedger party={view} onClose={() => setView(null)} />}
    </div>
  );
}

function PartyLedger({ party, onClose }) {
  const ctx = useFin();
  const rows = [
    ...ctx.sales.filter((r) => r.data.party_id === party.id).map((r) => ({ date: r.data.date, type: 'Sales', no: r.data.no, dr: lineTotal(r.data.items), cr: 0, status: r.data.status })),
    ...ctx.purchases.filter((r) => r.data.party_id === party.id).map((r) => ({ date: r.data.date, type: 'Purchase', no: r.data.no, dr: 0, cr: lineTotal(r.data.items), status: r.data.status })),
    ...ctx.expenses.filter((r) => r.data.party_id === party.id).map((r) => ({ date: r.data.date, type: `Expense (${r.data.mode})`, no: r.data.no, dr: 0, cr: r.data.mode === 'Credit' ? Number(r.data.amount) : 0, status: r.data.mode === 'Credit' ? r.data.status || 'Unpaid' : 'Paid' })),
    ...ctx.quotes.filter((r) => r.data.party_id === party.id).map((r) => ({ date: r.data.date, type: 'Quotation', no: r.data.no, dr: 0, cr: 0, amt: lineTotal(r.data.items), status: r.data.status })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const d = party.data;
  return (
    <Modal wide title={`📒 ${d.name}`} onClose={onClose}>
      <div className="hr-kv" style={{ marginBottom: 14 }}>
        <div><small>Type</small><b>{d.type}</b></div>
        <div><small>Contact</small><b>{d.contact || '—'} · {d.phone || '—'}</b></div>
        <div><small>E-mail</small><b>{d.email || '—'}</b></div>
        <div><small>PAN</small><b>{d.pan || '—'}</b></div>
        <div style={{ gridColumn: 'span 4' }}><small>Address</small><b>{[d.address, d.city, d.state, d.pincode].filter(Boolean).join(', ') || '—'}</b></div>
      </div>
      <div className="hr-table-wrap">
        <table className="hr-table compact">
          <thead><tr><th>Date</th><th>Type</th><th>No.</th><th className="r">Billed to them</th><th className="r">Billed by them</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}><td>{dmy(r.date)}</td><td>{r.type}</td><td>{r.no}</td><td className="r">{r.dr ? fmt(r.dr) : r.amt ? <small>quote {fmt(r.amt)}</small> : ''}</td><td className="r">{r.cr ? fmt(r.cr) : ''}</td><td>{r.status}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={6}>No entries yet</td></tr>}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
