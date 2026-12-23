'use client';
import { useFin, Stat, Panel, Empty, FinChart, fmt, ENTRY_KINDS } from './common';
import { KIND_META, lineTotal, today, ym, dmy } from '@/lib/fincalc';

export default function Overview({ go }) {
  const ctx = useFin();
  const cur = ym(today());
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 5 + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const sumDocs = (l, m) => l.filter((r) => !m || ym(r.data.date) === m).reduce((a, r) => a + lineTotal(r.data.items), 0);
  const sumExp = (m) => ctx.expenses.filter((r) => !m || ym(r.data.date) === m).reduce((a, r) => a + Number(r.data.amount || 0), 0);
  const prev = months[4];
  const sNow = sumDocs(ctx.sales, cur);
  const sPrev = sumDocs(ctx.sales, prev);
  const growth = sPrev ? Math.round(((sNow - sPrev) / sPrev) * 100) : null;
  const receivable = ctx.sales.filter((r) => r.data.status !== 'Paid');
  const payable = [...ctx.purchases.filter((r) => r.data.status !== 'Paid')];
  const payableAmt = payable.reduce((a, r) => a + lineTotal(r.data.items), 0) + ctx.expenses.filter((r) => r.data.mode === 'Credit' && r.data.status !== 'Paid').reduce((a, r) => a + Number(r.data.amount || 0), 0);
  const pending = ENTRY_KINDS.flatMap((kind) => ctx.list(kind).filter((r) => r.data.tally?.status !== 'exported').map((rec) => ({ kind, rec })));
  const openQ = ctx.quotes.filter((r) => ['Draft', 'Sent', 'Accepted'].includes(r.data.status));
  const profit = months.map((m) => sumDocs(ctx.sales, m) - sumDocs(ctx.purchases, m) - sumExp(m));
  const overdue = receivable.filter((r) => r.data.due_date && r.data.due_date < today()).sort((a, b) => a.data.due_date.localeCompare(b.data.due_date));
  const byHead = {};
  ctx.expenses.filter((r) => ym(r.data.date) === cur).forEach((r) => (byHead[r.data.head] = (byHead[r.data.head] || 0) + Number(r.data.amount || 0)));
  const heads = Object.entries(byHead).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const label = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' });

  return (
    <div className="hr-stack">
      <div className="hr-stats">
        <Stat icon="🧾" label="Sales this month" value={fmt(sNow)} sub={`${ctx.sales.filter((r) => ym(r.data.date) === cur).length} invoices${growth !== null ? ` · ${growth >= 0 ? '▲' : '▼'} ${Math.abs(growth)}% vs last month` : ''}`} color="#16a34a" />
        <Stat icon="🛒" label="Purchase this month" value={fmt(sumDocs(ctx.purchases, cur))} sub={`${ctx.purchases.filter((r) => ym(r.data.date) === cur).length} bills`} color="#2563eb" />
        <Stat icon="💸" label="Expenses this month" value={fmt(sumExp(cur))} sub={`${ctx.expenses.filter((r) => ym(r.data.date) === cur).length} entries`} color="#dc2626" />
        <Stat icon="📥" label="Receivable / Payable" value={fmt(receivable.reduce((a, r) => a + lineTotal(r.data.items), 0))} sub={`Payable ${fmt(payableAmt)}`} color="#7c3aed" />
      </div>

      <div className="hr-quick">
        {[
          ['sales', '🧾', 'New sales'],
          ['purchase', '🛒', 'New purchase'],
          ['expense', '💸', 'New expense'],
          ['quote', '📄', 'New quotation'],
          ['parties', '👥', 'Clients'],
          ['tally', '🔗', 'Tally export'],
        ].map(([k, i, l]) => (
          <button key={k} onClick={() => go(k)}><span>{i}</span>{l}</button>
        ))}
      </div>

      <div className="hr-grid-2 wide-left">
        <Panel title="📈 Sales vs Purchase vs Expense (6 months)">
          <FinChart
            labels={months.map(label)}
            datasets={[
              { label: 'Sales', data: months.map((m) => sumDocs(ctx.sales, m)), color: '#16a34a' },
              { label: 'Purchase', data: months.map((m) => sumDocs(ctx.purchases, m)), color: '#2563eb' },
              { label: 'Expense', data: months.map((m) => sumExp(m)), color: '#dc2626' },
            ]}
            money
            height={260}
          />
        </Panel>
        <Panel title="🔗 Waiting for Tally" right={pending.length > 0 && <button className="btn btn-green btn-sm" onClick={() => ctx.exportToTally(pending, 'All_pending')}>⬇ All pending XML</button>}>
          {pending.length ? (
            <div className="hr-table-wrap" style={{ maxHeight: 250 }}>
              <table className="hr-table compact">
                <tbody>
                  {pending.slice(0, 12).map(({ kind, rec }) => (
                    <tr key={rec.id}>
                      <td>{KIND_META[kind].icon} <b>{rec.data.no}</b></td>
                      <td><small>{kind === 'fin_expense' ? rec.data.head : ctx.partyName(rec.data.party_id)}</small></td>
                      <td>{kind !== 'fin_expense' && !ctx.inTally(ctx.partyName(rec.data.party_id)) ? <span className="chip fin-warn">New ledger + voucher</span> : kind === 'fin_expense' && !ctx.inTally(rec.data.head) ? <span className="chip fin-warn">New ledger + voucher</span> : <span className="chip fin-blue">Voucher only</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon="✅" text="Everything is in Tally" />
          )}
        </Panel>
      </div>

      <div className="hr-grid-3">
        <Panel title="💹 Profit (Sales − Purchase − Expense)">
          <FinChart type="line" labels={months.map(label)} datasets={[{ label: 'Profit', data: profit, color: '#1e3a8a' }]} money height={200} />
        </Panel>
        <Panel title="🏷 Expense heads (this month)">{heads.length ? <FinChart type="doughnut" labels={heads.map((h) => h[0])} datasets={[{ label: 'Amount', data: heads.map((h) => h[1]) }]} money height={200} /> : <Empty text="No expenses this month" />}</Panel>
        <Panel title="📄 Open quotations" right={<button className="btn btn-ghost btn-sm" onClick={() => go('quote')}>Open ›</button>}>
          <div className="fin-big">{openQ.length}</div>
          <div className="hint">{fmt(openQ.reduce((a, r) => a + lineTotal(r.data.items), 0))} · {ctx.quotes.filter((r) => r.data.status === 'Converted').length} converted to sales</div>
          {openQ.slice(0, 4).map((r) => (
            <div key={r.id} className="fin-line"><span>{r.data.no} · {ctx.partyName(r.data.party_id)}</span><b>{fmt(lineTotal(r.data.items))}</b></div>
          ))}
        </Panel>
      </div>

      <Panel title="⏰ Overdue invoices (to collect)">
        {overdue.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table compact">
              <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Due</th><th>Days late</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {overdue.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.data.no}</b></td>
                    <td>{ctx.partyName(r.data.party_id)}</td>
                    <td>{dmy(r.data.date)}</td>
                    <td>{dmy(r.data.due_date)}</td>
                    <td><span className="chip fin-bad">{Math.round((new Date(today()) - new Date(r.data.due_date)) / 86400000)} days</span></td>
                    <td className="r"><b>{fmt(lineTotal(r.data.items))}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="🎉" text="No overdue invoices" />
        )}
      </Panel>
    </div>
  );
}
