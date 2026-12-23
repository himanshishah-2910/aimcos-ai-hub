'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, useHub } from '@/components/Shell';
import { finSettings, docTotal, nextNo, KIND_META } from '@/lib/fincalc';
import { buildXml, downloadText } from '@/lib/tally';

export { Stat, Modal, Field, Panel, Empty, HRChart as FinChart, downloadExcel, printHtml, esc, tableHtml, fmtDate, COLORS } from '@/components/hr/common';

const KINDS = ['fin_party', 'fin_product', 'fin_sale', 'fin_purchase', 'fin_expense', 'fin_quote', 'fin_export', 'fin_settings'];
export const ENTRY_KINDS = ['fin_sale', 'fin_purchase', 'fin_expense'];

const Ctx = createContext(null);
export const useFin = () => useContext(Ctx);

const byDateDesc = (a, b) => String(b.data.date || '').localeCompare(String(a.data.date || '')) || String(b.data.no || '').localeCompare(String(a.data.no || ''), undefined, { numeric: true });

export function FinProvider({ children }) {
  const { toast } = useHub();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const seeded = useRef(false);

  const load = useCallback(async () => {
    try {
      let d = await apiFetch(`/api/fin?kinds=${KINDS.join(',')}`);
      if (!seeded.current && !(d.data.fin_party || []).length && !(d.data.fin_sale || []).length) {
        seeded.current = true;
        setSeeding(true);
        await apiFetch('/api/fin/seed', { body: {} });
        d = await apiFetch(`/api/fin?kinds=${KINDS.join(',')}`);
        setSeeding(false);
      }
      setData(d.data);
    } catch (e) {
      setSeeding(false);
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const merge = (items) =>
    setData((prev) => {
      const next = { ...prev };
      for (const it of items) {
        const list = next[it.kind] || [];
        const i = list.findIndex((x) => x.id === it.id);
        next[it.kind] = i >= 0 ? list.map((x) => (x.id === it.id ? it : x)) : [it, ...list];
      }
      return next;
    });

  const save = useCallback(async (kind, data, id) => {
    const d = await apiFetch('/api/fin', { body: { kind, id, data } });
    merge([d.item]);
    return d.item;
  }, []);

  const saveMany = useCallback(async (many) => {
    if (!many.length) return [];
    const d = await apiFetch('/api/fin', { body: { many } });
    merge(d.items);
    return d.items;
  }, []);

  const remove = useCallback(async (kind, id) => {
    await apiFetch(`/api/fin?id=${id}`, { method: 'DELETE' });
    setData((prev) => ({ ...prev, [kind]: (prev[kind] || []).filter((x) => x.id !== id) }));
  }, []);

  const value = useMemo(() => {
    if (!data) return null;
    const settingsRec = (data.fin_settings || [])[0] || null;
    const settings = finSettings(settingsRec);
    const parties = [...(data.fin_party || [])].sort((a, b) => a.data.name.localeCompare(b.data.name));
    const products = [...(data.fin_product || [])].sort((a, b) => a.data.name.localeCompare(b.data.name));
    const partyById = Object.fromEntries(parties.map((p) => [p.id, p]));
    const productById = Object.fromEntries(products.map((p) => [p.id, p]));
    const list = (k) => [...(data[k] || [])].sort(byDateDesc);
    const headMap = {};
    settings.heads.forEach((h) => (headMap[h.name.toLowerCase()] = h.group));
    settings.purchase_ledgers.forEach((n) => (headMap[n.toLowerCase()] = headMap[n.toLowerCase()] || 'Purchase Accounts'));
    settings.sales_ledgers.forEach((n) => (headMap[n.toLowerCase()] = 'Sales Accounts'));
    const headGroup = (n) => headMap[String(n || '').toLowerCase()];
    const exportedLedgers = (data.fin_export || []).flatMap((e) => e.data.ledgers || []);
    const knownLedgers = [...new Set([...(settings.known_ledgers || []), ...exportedLedgers])];
    const xctx = { settings, partyById, productById, headGroup, knownLedgers };
    const knownSet = new Set(knownLedgers.map((n) => n.toLowerCase()));
    return {
      raw: data,
      settingsRec,
      settings,
      parties,
      products,
      partyById,
      productById,
      sales: list('fin_sale'),
      purchases: list('fin_purchase'),
      expenses: list('fin_expense'),
      quotes: list('fin_quote'),
      exports: [...(data.fin_export || [])].sort((a, b) => String(b.data.at).localeCompare(String(a.data.at))),
      list,
      partyName: (id) => partyById[id]?.data.name || '—',
      total: (kind, r) => docTotal(kind, r.data),
      nextNo: (kind) => nextNo(data[kind] || [], settings.prefix[KIND_META[kind].key]),
      headGroup,
      knownLedgers,
      inTally: (name) => knownSet.has(String(name || '').toLowerCase()) || ['cash', 'profit & loss a/c'].includes(String(name || '').toLowerCase()),
      xctx,
      save,
      saveMany,
      remove,
      reload: load,
    };
  }, [data, save, saveMany, remove, load]);

  // Download Tally XML for entries and remember what went to Tally.
  const exportToTally = useCallback(
    async (items, label = 'entries') => {
      if (!value || !items.length) return;
      const { xml, newLedgers, vouchers } = buildXml(items, value.xctx);
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      const file = `Tally_${label.replace(/[^A-Za-z0-9]+/g, '_')}_${stamp}.xml`;
      downloadText(file, xml);
      const at = new Date().toISOString();
      try {
        await saveMany([
          { kind: 'fin_export', data: { at, file, label, ledgers: newLedgers.map((l) => l.name), ledger_details: newLedgers.map((l) => ({ name: l.name, group: l.group })), vouchers: vouchers.map((v) => ({ type: v.type, no: v.number, date: v.date, amount: v.entries.filter((e) => e.dr).reduce((a, e) => a + Number(e.amount), 0) })), ids: items.map((i) => i.rec.id) } },
          ...items.map(({ kind, rec }) => ({ kind, id: rec.id, data: { ...rec.data, tally: { status: 'exported', at, file } } })),
        ]);
        toast(`Tally XML downloaded · ${vouchers.length} voucher${vouchers.length === 1 ? '' : 's'}${newLedgers.length ? ` + ${newLedgers.length} new ledger${newLedgers.length === 1 ? '' : 's'}` : ''}`);
      } catch (e) {
        toast('XML downloaded, but could not mark entries as sent: ' + e.message, 'error');
      }
    },
    [value, saveMany, toast]
  );

  if (error) return <div className="empty">Could not load Finance data: {error}</div>;
  if (seeding) return <div className="empty"><span className="spinner dark" /> Setting up demo books (clients, products, 3 months of sales, purchases and expenses)… about 15 seconds.</div>;
  if (!value) return <div className="empty"><span className="spinner dark" /> Loading Finance data…</div>;
  return <Ctx.Provider value={{ ...value, exportToTally }}>{children}</Ctx.Provider>;
}

export const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function TallyChip({ rec }) {
  const t = rec.data.tally;
  return t?.status === 'exported' ? <span className="chip fin-ok" title={t.file}>✓ Sent</span> : <span className="chip fin-pend">Pending</span>;
}

export function PartySelect({ value, onChange, types, placeholder = 'Select party', style }) {
  const { parties } = useFin();
  const list = parties.filter((p) => !types || types.includes(p.data.type) || p.data.type === 'Both');
  return (
    <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value)} style={style}>
      <option value="">{placeholder}</option>
      {list.map((p) => (
        <option key={p.id} value={p.id}>
          {p.data.name}
          {p.data.city ? ` · ${p.data.city}` : ''}
        </option>
      ))}
    </select>
  );
}

export function MonthFilter({ value, onChange, months }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 'auto' }}>
      <option value="">All months</option>
      {months.map((m) => (
        <option key={m} value={m}>
          {new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
        </option>
      ))}
    </select>
  );
}

export const monthsOf = (lists) => [...new Set(lists.flat().map((r) => String(r.data.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
