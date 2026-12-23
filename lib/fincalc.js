// Finance Module defaults and helpers.

export const EXPENSE_HEADS = [
  { name: 'Office Rent', group: 'Indirect Expenses' },
  { name: 'Electricity Expenses', group: 'Indirect Expenses' },
  { name: 'Telephone & Internet', group: 'Indirect Expenses' },
  { name: 'Salaries & Wages', group: 'Indirect Expenses' },
  { name: 'Staff Welfare', group: 'Indirect Expenses' },
  { name: 'Travelling Expenses', group: 'Indirect Expenses' },
  { name: 'Conveyance', group: 'Indirect Expenses' },
  { name: 'Printing & Stationery', group: 'Indirect Expenses' },
  { name: 'Advertising & Marketing', group: 'Indirect Expenses' },
  { name: 'Software Subscription', group: 'Indirect Expenses' },
  { name: 'Professional Fees', group: 'Indirect Expenses' },
  { name: 'Bank Charges', group: 'Indirect Expenses' },
  { name: 'Repairs & Maintenance', group: 'Indirect Expenses' },
  { name: 'Office Expenses', group: 'Indirect Expenses' },
  { name: 'Courier & Postage', group: 'Indirect Expenses' },
  { name: 'Business Promotion', group: 'Indirect Expenses' },
  { name: 'Miscellaneous Expenses', group: 'Indirect Expenses' },
  { name: 'Freight Inward', group: 'Direct Expenses' },
  { name: 'Job Work Charges', group: 'Direct Expenses' },
  { name: 'Power & Fuel', group: 'Direct Expenses' },
];

export const DEFAULT_FIN = {
  company: 'AIMCOS',
  address: 'Vadodara, Gujarat',
  phone: '',
  email: '',
  tally_company: 'AIMCOS',
  edu_mode: true,
  sales_ledgers: ['Sales - Services', 'Sales - Training'],
  sales_ledger: 'Sales - Services',
  purchase_ledgers: ['Purchases', 'Purchase - Hardware & Tools'],
  purchase_ledger: 'Purchases',
  cash_ledger: 'Cash',
  banks: ['HDFC Bank'],
  bank_ledger: 'HDFC Bank',
  heads: EXPENSE_HEADS,
  known_ledgers: [],
  prefix: { sale: 'S-', purchase: 'P-', expense: 'E-', quote: 'Q-' },
  vch_sales: 'Sales',
  vch_purchase: 'Purchase',
  vch_payment: 'Payment',
  vch_journal: 'Journal',
  quote_terms: 'Prices valid for 15 days.\n50% advance with order, balance on completion.\nTaxes extra if applicable.',
  invoice_terms: 'Payment due within 15 days.\nThank you for your business.',
};

export function finSettings(rec) {
  const d = rec?.data || {};
  return { ...DEFAULT_FIN, ...d, prefix: { ...DEFAULT_FIN.prefix, ...(d.prefix || {}) }, heads: d.heads?.length ? d.heads : EXPENSE_HEADS };
}

export const KIND_META = {
  fin_sale: { label: 'Sales', one: 'Sales invoice', key: 'sale', icon: '🧾', color: '#16a34a' },
  fin_purchase: { label: 'Purchase', one: 'Purchase bill', key: 'purchase', icon: '🛒', color: '#2563eb' },
  fin_expense: { label: 'Expense', one: 'Expense', key: 'expense', icon: '💸', color: '#dc2626' },
  fin_quote: { label: 'Quotation', one: 'Quotation', key: 'quote', icon: '📄', color: '#7c3aed' },
};

export const lineTotal = (items) => (items || []).reduce((a, i) => a + Number(i.qty || 0) * Number(i.rate || 0), 0);
export const docTotal = (kind, d) => (kind === 'fin_expense' ? Number(d.amount || 0) : lineTotal(d.items));

export function nextNo(list, prefix) {
  let max = 0;
  for (const r of list) {
    const m = String(r.data.no || '').match(/(\d+)\s*$/);
    if (m && String(r.data.no).startsWith(prefix)) max = Math.max(max, Number(m[1]));
  }
  return prefix + String(max + 1).padStart(4, '0');
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const ym = (iso) => String(iso || '').slice(0, 7);
export const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : '—');
