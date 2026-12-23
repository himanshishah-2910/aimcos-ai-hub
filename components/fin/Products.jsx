'use client';
import { useState } from 'react';
import { useHub } from '@/components/Shell';
import { useFin, Stat, Modal, Field, Panel, Empty, FinChart, downloadExcel, fmt } from './common';

function ProductModal({ rec, onClose }) {
  const { save, settings, products } = useFin();
  const { toast } = useHub();
  const [d, setD] = useState(rec?.data || { name: '', code: '', type: 'Service', unit: 'Nos', rate: '', purchase_rate: '', sales_ledger: settings.sales_ledger, description: '', active: true });
  const set = (k, v) => setD((p) => ({ ...p, [k]: v }));
  const submit = async () => {
    if (!d.name.trim()) return toast('Name is required', 'error');
    if (products.some((p) => p.data.name.toLowerCase() === d.name.trim().toLowerCase() && p.id !== rec?.id)) return toast('Product already exists', 'error');
    await save('fin_product', { ...d, name: d.name.trim(), rate: Number(d.rate || 0), purchase_rate: Number(d.purchase_rate || 0) }, rec?.id);
    toast('Product saved');
    onClose();
  };
  return (
    <Modal title={rec ? `Edit ${rec.data.name}` : 'New product / service'} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit}>💾 Save</button></>}>
      <div className="hr-form">
        <Field label="Name *" span={2}><input className="input" value={d.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
        <Field label="Code"><input className="input" value={d.code} onChange={(e) => set('code', e.target.value)} /></Field>
        <Field label="Type">
          <select className="select" value={d.type} onChange={(e) => set('type', e.target.value)}><option>Service</option><option>Goods</option></select>
        </Field>
        <Field label="Unit"><input className="input" value={d.unit} onChange={(e) => set('unit', e.target.value)} placeholder="Nos, Hrs, Days, Month…" /></Field>
        <Field label="Sales ledger (Tally)">
          <select className="select" value={d.sales_ledger} onChange={(e) => set('sales_ledger', e.target.value)}>
            {settings.sales_ledgers.map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Field label="Selling rate ₹"><input type="number" className="input" value={d.rate} onChange={(e) => set('rate', e.target.value)} /></Field>
        <Field label="Purchase / cost rate ₹"><input type="number" className="input" value={d.purchase_rate} onChange={(e) => set('purchase_rate', e.target.value)} /></Field>
        <Field label="Status">
          <select className="select" value={d.active ? 'Active' : 'Inactive'} onChange={(e) => set('active', e.target.value === 'Active')}><option>Active</option><option>Inactive</option></select>
        </Field>
        <Field label="Default description (printed on invoice)" span={3}><textarea className="textarea" rows={2} value={d.description} onChange={(e) => set('description', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export default function Products() {
  const ctx = useFin();
  const { toast } = useHub();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const usage = {};
  for (const [k, list] of [['s', ctx.sales], ['q', ctx.quotes], ['p', ctx.purchases]])
    for (const r of list)
      for (const it of r.data.items || []) {
        if (!it.product_id) continue;
        const u = (usage[it.product_id] ||= { s: 0, q: 0, p: 0, qty: 0 });
        u[k] += Number(it.qty || 0) * Number(it.rate || 0);
        if (k === 's') u.qty += Number(it.qty || 0);
      }
  const shown = ctx.products.filter((p) => !q || `${p.data.name} ${p.data.code} ${p.data.description}`.toLowerCase().includes(q.toLowerCase()));
  const top = ctx.products.map((p) => [p.data.name, usage[p.id]?.s || 0]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="📦" label="Products & services" value={ctx.products.length} sub={`${ctx.products.filter((p) => p.data.active !== false).length} active`} color="#2563eb" />
        <Stat icon="🏆" label="Best seller" value={top[0]?.[0] || '—'} sub={top[0] ? fmt(top[0][1]) : ''} color="#16a34a" />
        <Stat icon="🧮" label="Sales ledgers" value={ctx.settings.sales_ledgers.length} sub={ctx.settings.sales_ledgers.join(', ')} color="#7c3aed" />
      </div>
      <Panel title="🏆 Sales by product / service">{top.length ? <FinChart labels={top.map((t) => t[0])} datasets={[{ label: 'Sales', data: top.map((t) => t[1]), color: '#16a34a' }]} horizontal money height={260} /> : <Empty text="No sales yet" />}</Panel>
      <Panel
        title="📦 Product master"
        right={
          <>
            <button className="btn btn-ghost" onClick={() => downloadExcel('Products', [{ name: 'Products', rows: ctx.products.map((p) => ({ Name: p.data.name, Code: p.data.code, Type: p.data.type, Unit: p.data.unit, Rate: p.data.rate, 'Cost rate': p.data.purchase_rate, 'Sales ledger': p.data.sales_ledger, Sold: usage[p.id]?.s || 0 })) }])}>⬇ Excel</button>
            <button className="btn btn-primary" onClick={() => setEdit({})}>➕ New product</button>
          </>
        }
      >
        <input className="input hr-filters" placeholder="🔍 Search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
        {shown.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead><tr><th>Name</th><th>Code</th><th>Type</th><th>Unit</th><th className="r">Rate</th><th className="r">Cost</th><th className="r">Margin</th><th>Sales ledger</th><th className="r">Sold (₹)</th><th className="r">Quoted (₹)</th><th></th></tr></thead>
              <tbody>
                {shown.map((p) => {
                  const m = p.data.rate && p.data.purchase_rate ? Math.round(((p.data.rate - p.data.purchase_rate) / p.data.rate) * 100) : null;
                  return (
                    <tr key={p.id} style={p.data.active === false ? { opacity: 0.5 } : undefined}>
                      <td><b>{p.data.name}</b>{p.data.description && <><br /><small>{p.data.description}</small></>}</td>
                      <td>{p.data.code}</td>
                      <td><span className={`chip ${p.data.type === 'Goods' ? 'fin-blue' : 'fin-ok'}`}>{p.data.type}</span></td>
                      <td>{p.data.unit}</td>
                      <td className="r">{fmt(p.data.rate)}</td>
                      <td className="r">{p.data.purchase_rate ? fmt(p.data.purchase_rate) : '—'}</td>
                      <td className="r">{m === null ? '—' : <b className={m >= 30 ? 'txt-ok' : 'txt-warn'}>{m}%</b>}</td>
                      <td><small>{p.data.sales_ledger}</small></td>
                      <td className="r">{usage[p.id]?.s ? fmt(usage[p.id].s) : '—'}</td>
                      <td className="r">{usage[p.id]?.q ? fmt(usage[p.id].q) : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setEdit(p)}>✏️</button>
                        <button className="btn btn-ghost btn-sm" onClick={async () => { if (usage[p.id]) return toast('Used in entries — mark it Inactive instead', 'error'); if (confirm(`Delete ${p.data.name}?`)) await ctx.remove('fin_product', p.id); }}>🗑</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="📦" text="No products" />
        )}
      </Panel>
      {edit && <ProductModal rec={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </div>
  );
}
