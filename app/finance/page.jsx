'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { FinProvider } from '@/components/fin/common';
import Overview from '@/components/fin/Overview';
import Docs from '@/components/fin/Docs';
import Expense from '@/components/fin/Expense';
import Parties from '@/components/fin/Parties';
import Products from '@/components/fin/Products';
import TallyExport from '@/components/fin/TallyExport';
import Reports from '@/components/fin/Reports';

const TABS = [
  ['overview', '🏠', 'Overview'],
  ['sales', '🧾', 'Sales'],
  ['purchase', '🛒', 'Purchase'],
  ['expense', '💸', 'Expense'],
  ['quote', '📄', 'Quotation'],
  ['parties', '👥', 'Clients & Suppliers'],
  ['products', '📦', 'Products'],
  ['tally', '🔗', 'Tally Export'],
  ['reports', '📊', 'Reports'],
];

function Finance() {
  const [tab, setTab] = useState('overview');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && TABS.some((x) => x[0] === t)) setTab(t);
  }, []);
  const go = (t) => {
    setTab(t);
    window.history.replaceState(null, '', `/finance?tab=${t}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <FinProvider>
      <div className="hr-tabs">
        {TABS.map(([k, i, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            <span>{i}</span>
            {l}
          </button>
        ))}
      </div>
      <div className="hr-body">
        {tab === 'overview' && <Overview go={go} />}
        {tab === 'sales' && <Docs key="s" kind="fin_sale" go={go} />}
        {tab === 'purchase' && <Docs key="p" kind="fin_purchase" go={go} />}
        {tab === 'expense' && <Expense />}
        {tab === 'quote' && <Docs key="q" kind="fin_quote" go={go} />}
        {tab === 'parties' && <Parties />}
        {tab === 'products' && <Products />}
        {tab === 'tally' && <TallyExport />}
        {tab === 'reports' && <Reports />}
      </div>
    </FinProvider>
  );
}

export default function Page() {
  return (
    <Shell title="Finance Module" icon="💼" color="hr" showLang={false} wide>
      <Finance />
    </Shell>
  );
}
