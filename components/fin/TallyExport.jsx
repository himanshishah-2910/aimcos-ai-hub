'use client';
import { useState } from 'react';
import { useHub, apiFetch } from '@/components/Shell';
import { useFin, Stat, Field, Panel, Empty, fmt, ENTRY_KINDS } from './common';
import { KIND_META, docTotal, dmy } from '@/lib/fincalc';
import { buildXml, downloadText, parseTallyLedgers, TALLY_GROUPS } from '@/lib/tally';

const listText = (a) => (a || []).join(', ');
const textList = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

export default function TallyExport() {
  const ctx = useFin();
  const { toast } = useHub();
  const st = ctx.settings;
  const [f, setF] = useState(() => ({ ...st, sales_ledgers_t: listText(st.sales_ledgers), purchase_ledgers_t: listText(st.purchase_ledgers), banks_t: listText(st.banks) }));
  const [heads, setHeads] = useState(st.heads);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const pending = ENTRY_KINDS.flatMap((kind) => ctx.list(kind).filter((r) => r.data.tally?.status !== 'exported').map((rec) => ({ kind, rec })));
  const preview = pending.length ? buildXml(pending, ctx.xctx) : null;
  const sentCount = ENTRY_KINDS.reduce((a, k) => a + ctx.list(k).filter((r) => r.data.tally?.status === 'exported').length, 0);

  const saveSettings = async (patch = {}) => {
    const sales_ledgers = textList(f.sales_ledgers_t);
    const purchase_ledgers = textList(f.purchase_ledgers_t);
    const banks = textList(f.banks_t);
    if (!sales_ledgers.length || !purchase_ledgers.length) return toast('Keep at least one sales and one purchase ledger', 'error');
    const { sales_ledgers_t, purchase_ledgers_t, banks_t, ...rest } = f; // eslint-disable-line no-unused-vars
    const data = {
      ...rest,
      sales_ledgers,
      purchase_ledgers,
      banks: banks.length ? banks : ['HDFC Bank'],
      sales_ledger: sales_ledgers.includes(f.sales_ledger) ? f.sales_ledger : sales_ledgers[0],
      purchase_ledger: purchase_ledgers.includes(f.purchase_ledger) ? f.purchase_ledger : purchase_ledgers[0],
      bank_ledger: banks.includes(f.bank_ledger) ? f.bank_ledger : banks[0] || 'HDFC Bank',
      heads: heads.filter((h) => h.name.trim()).map((h) => ({ name: h.name.trim(), group: h.group })),
      known_ledgers: st.known_ledgers,
      ...patch,
    };
    await ctx.save('fin_settings', data, ctx.settingsRec?.id);
    toast('Settings saved');
  };

  const addKnown = async (names) => {
    const merged = [...new Set([...(st.known_ledgers || []), ...names.map((n) => n.trim()).filter(Boolean)])];
    await ctx.save('fin_settings', { ...(ctx.settingsRec?.data || st), known_ledgers: merged }, ctx.settingsRec?.id);
    toast(`${merged.length - (st.known_ledgers || []).length} ledger names added`);
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let text = await file.text();
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const found = parseTallyLedgers(text);
    e.target.value = '';
    if (!found.length) return toast('No ledgers found in this file. Export "List of Accounts" as XML from Tally.', 'error');
    await addKnown(found.map((l) => l.name));
  };

  const redownload = (ex) => {
    const items = ENTRY_KINDS.flatMap((kind) => ctx.list(kind).filter((r) => (ex.data.ids || []).includes(r.id)).map((rec) => ({ kind, rec })));
    if (!items.length) return toast('Those entries no longer exist', 'error');
    const known = ctx.knownLedgers.filter((n) => !(ex.data.ledgers || []).includes(n));
    const { xml } = buildXml(items, { ...ctx.xctx, knownLedgers: known });
    downloadText(ex.data.file || 'Tally_again.xml', xml);
  };

  const undo = async (ex) => {
    if (!confirm('Mark these entries as NOT sent to Tally (e.g. the import failed)? Their ledgers will be created again in the next XML.')) return;
    const many = ENTRY_KINDS.flatMap((kind) =>
      ctx
        .list(kind)
        .filter((r) => (ex.data.ids || []).includes(r.id))
        .map((r) => {
          const { tally, ...rest } = r.data; // eslint-disable-line no-unused-vars
          return { kind, id: r.id, data: rest };
        })
    );
    await ctx.saveMany(many);
    await ctx.remove('fin_export', ex.id);
    toast('Marked as pending again');
  };

  const resetDemo = async () => {
    if (!confirm('Delete ALL finance data (parties, products, sales, purchases, expenses, quotations, export history, settings) and load the demo books again?')) return;
    setBusy(true);
    try {
      await apiFetch('/api/fin/seed', { body: { reset: true } });
      toast('Demo books loaded');
      await ctx.reload();
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy(false);
  };

  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="⏳" label="Waiting for Tally" value={pending.length} sub={preview ? `${preview.newLedgers.length} new ledgers` : 'All sent'} color="#d97706" />
        <Stat icon="✅" label="Sent to Tally" value={sentCount} sub={`${ctx.exports.length} XML files`} color="#16a34a" />
        <Stat icon="📒" label="Ledgers known in Tally" value={ctx.knownLedgers.length} color="#2563eb" />
        <Stat icon="🎓" label="Tally mode" value={st.edu_mode ? 'Educational' : 'Licensed'} sub={st.edu_mode ? 'dates → 1st of month' : 'real dates'} color="#7c3aed" />
      </div>

      <div className="hr-grid-2 wide-left">
        <Panel title="⏳ Everything waiting for Tally" right={pending.length > 0 && <button className="btn btn-green" onClick={() => ctx.exportToTally(pending, 'All_pending')}>⬇ Download ONE XML ({pending.length} entries)</button>}>
          {pending.length ? (
            <>
              {preview.newLedgers.length > 0 && (
                <div className="fin-newl">
                  <b>New ledgers this XML will create first:</b>
                  <div className="fin-chips">{preview.newLedgers.map((l) => <span key={l.name} className="chip fin-warn">{l.name} <small>· {l.group}</small></span>)}</div>
                </div>
              )}
              <div className="hr-table-wrap" style={{ maxHeight: 360 }}>
                <table className="hr-table compact">
                  <thead><tr><th>Type</th><th>Date</th><th>No.</th><th>Party / head</th><th className="r">Amount</th></tr></thead>
                  <tbody>
                    {pending.map(({ kind, rec }) => (
                      <tr key={rec.id}>
                        <td>{KIND_META[kind].icon} {KIND_META[kind].label}</td>
                        <td>{dmy(rec.data.date)}</td>
                        <td><b>{rec.data.no}</b></td>
                        <td>{kind === 'fin_expense' ? rec.data.head : ctx.partyName(rec.data.party_id)}</td>
                        <td className="r">{fmt(docTotal(kind, rec.data))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <Empty icon="✅" text="Everything is already in Tally" />
          )}
        </Panel>
        <Panel title="📥 How to load the XML in Tally">
          <div className="fin-how">
            {[
              ['Open TallyPrime', `Open company "${st.tally_company || st.company}" (same name as in settings below).`],
              ['Import', 'Press Alt+O (Import) → Transactions. (Tally.ERP 9: Gateway → Import Data → Vouchers.)'],
              ['Pick the file', 'Choose the downloaded Tally_….xml file. Behaviour if exists: "Combine / Add".'],
              ['Done', 'New party / expense ledgers are created under the right group first, then the vouchers are posted. Check Day Book.'],
              ['If something fails', 'Tally shows the count of errors; open Tally.imp in the Tally folder for the reason. Then use "Mark not sent" in the history and fix the entry.'],
            ].map(([t, d], i) => (
              <div className="fin-step" key={i}><span className="fin-n">{i + 1}</span><div><b>{t}</b><br /><small>{d}</small></div></div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="📒 Ledgers already in Tally">
        <p className="hint">The module creates a ledger only if Tally does not have it. It remembers every ledger it has sent. To teach it your existing Tally ledgers: in Tally open <b>Chart of Accounts → Ledgers</b> (or Display More Reports → List of Accounts), press <b>Alt+E Export → XML</b>, and upload that file here.</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <label className="btn btn-primary">📂 Upload Tally ledger XML<input type="file" accept=".xml,text/xml" hidden onChange={onFile} /></label>
          <input className="input" style={{ maxWidth: 420 }} placeholder="…or type names, comma separated (e.g. Cash, HDFC Bank, Office Rent)" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn btn-ghost" onClick={() => { addKnown(textList(paste)); setPaste(''); }}>Add</button>
        </div>
        <div className="fin-chips">
          {ctx.knownLedgers.map((n) => (
            <span key={n} className="chip fin-ok">
              {n}
              {(st.known_ledgers || []).includes(n) && <button className="chip-x" title="Remove" onClick={() => ctx.save('fin_settings', { ...(ctx.settingsRec?.data || st), known_ledgers: st.known_ledgers.filter((x) => x !== n) }, ctx.settingsRec?.id)}>✕</button>}
            </span>
          ))}
          {!ctx.knownLedgers.length && <span className="hint">None yet — first XML will create every ledger it needs.</span>}
        </div>
      </Panel>

      <Panel title="🗂 Export history">
        {ctx.exports.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table compact">
              <thead><tr><th>When</th><th>File</th><th>Vouchers</th><th>New ledgers</th><th className="r">Amount</th><th></th></tr></thead>
              <tbody>
                {ctx.exports.map((ex) => (
                  <tr key={ex.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(ex.data.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td><small>{ex.data.file}</small></td>
                    <td><small>{(ex.data.vouchers || []).map((v) => v.no).join(', ')}</small></td>
                    <td><small>{(ex.data.ledgers || []).join(', ') || '—'}</small></td>
                    <td className="r">{fmt((ex.data.vouchers || []).reduce((a, v) => a + Number(v.amount || 0), 0))}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => redownload(ex)}>⬇ Again</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => undo(ex)}>↺ Mark not sent</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="🗂" text="No XML downloaded yet" />
        )}
      </Panel>

      <Panel title="⚙ Tally & company settings" right={<button className="btn btn-primary" onClick={() => saveSettings()}>💾 Save settings</button>}>
        <div className="hr-form four">
          <Field label="Company name (printed)"><input className="input" value={f.company} onChange={(e) => set('company', e.target.value)} /></Field>
          <Field label="Company name in Tally (exact)"><input className="input" value={f.tally_company} onChange={(e) => set('tally_company', e.target.value)} /></Field>
          <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="E-mail"><input className="input" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Address (printed)" span={2}><input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
          <Field label="Tally licence" span={2}>
            <label className="hr-check" style={{ marginTop: 8 }}>
              <input type="checkbox" checked={!!f.edu_mode} onChange={(e) => set('edu_mode', e.target.checked)} /> Educational mode (Tally accepts only the 1st, 2nd & 31st — XML date moves to the 1st, real date in narration)
            </label>
          </Field>
          <Field label="Sales ledgers (comma separated)" span={2}><input className="input" value={f.sales_ledgers_t} onChange={(e) => set('sales_ledgers_t', e.target.value)} /></Field>
          <Field label="Default sales ledger">
            <select className="select" value={f.sales_ledger} onChange={(e) => set('sales_ledger', e.target.value)}>{textList(f.sales_ledgers_t).map((l) => <option key={l}>{l}</option>)}</select>
          </Field>
          <Field label="Cash ledger"><input className="input" value={f.cash_ledger} onChange={(e) => set('cash_ledger', e.target.value)} /></Field>
          <Field label="Purchase ledgers (comma separated)" span={2}><input className="input" value={f.purchase_ledgers_t} onChange={(e) => set('purchase_ledgers_t', e.target.value)} /></Field>
          <Field label="Default purchase ledger">
            <select className="select" value={f.purchase_ledger} onChange={(e) => set('purchase_ledger', e.target.value)}>{textList(f.purchase_ledgers_t).map((l) => <option key={l}>{l}</option>)}</select>
          </Field>
          <Field label="Bank ledgers (comma separated)"><input className="input" value={f.banks_t} onChange={(e) => set('banks_t', e.target.value)} /></Field>
          <Field label="Voucher type: Sales"><input className="input" value={f.vch_sales} onChange={(e) => set('vch_sales', e.target.value)} /></Field>
          <Field label="Voucher type: Purchase"><input className="input" value={f.vch_purchase} onChange={(e) => set('vch_purchase', e.target.value)} /></Field>
          <Field label="Voucher type: Payment"><input className="input" value={f.vch_payment} onChange={(e) => set('vch_payment', e.target.value)} /></Field>
          <Field label="Voucher type: Journal"><input className="input" value={f.vch_journal} onChange={(e) => set('vch_journal', e.target.value)} /></Field>
          {['sale', 'purchase', 'expense', 'quote'].map((k) => (
            <Field key={k} label={`Number prefix: ${k}`}><input className="input" value={f.prefix[k]} onChange={(e) => set('prefix', { ...f.prefix, [k]: e.target.value })} /></Field>
          ))}
          <Field label="Quotation terms" span={2}><textarea className="textarea" rows={3} value={f.quote_terms} onChange={(e) => set('quote_terms', e.target.value)} /></Field>
          <Field label="Invoice terms" span={2}><textarea className="textarea" rows={3} value={f.invoice_terms} onChange={(e) => set('invoice_terms', e.target.value)} /></Field>
        </div>
      </Panel>

      <Panel title="🏷 Expense heads → Tally groups (P&L)" right={<button className="btn btn-primary" onClick={() => saveSettings()}>💾 Save heads</button>}>
        <div className="fin-heads">
          {heads.map((h, i) => (
            <div key={i} className="fin-head">
              <input className="input" value={h.name} onChange={(e) => setHeads(heads.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
              <select className="select" value={h.group} onChange={(e) => setHeads(heads.map((x, k) => (k === i ? { ...x, group: e.target.value } : x)))}>
                {TALLY_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </select>
              <button className="btn btn-ghost btn-sm" onClick={() => setHeads(heads.filter((_, k) => k !== i))}>✕</button>
            </div>
          ))}
        </div>
        <button className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => setHeads([...heads, { name: '', group: 'Indirect Expenses' }])}>➕ Add head</button>
      </Panel>

      <Panel title="🧪 Demo data">
        <p className="hint">Before a live demo, restore the sample books (clients, products, Oct–Dec sales, purchases, expenses and quotations). This replaces all Finance data.</p>
        <button className="btn btn-danger" disabled={busy} onClick={resetDemo}>{busy ? 'Loading… about 15 seconds' : '↺ Reset to demo data'}</button>
      </Panel>
    </div>
  );
}
