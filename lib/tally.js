// Tally XML builder for the Finance Module (TallyPrime / Tally.ERP 9 import format).
// Accounting vouchers (no inventory, no GST). Debit amounts are negative with ISDEEMEDPOSITIVE=Yes,
// credit amounts positive with ISDEEMEDPOSITIVE=No — Tally's own convention.

export const PREDEFINED_LEDGERS = ['Cash', 'Profit & Loss A/c'];

export const TALLY_GROUPS = [
  'Sundry Debtors',
  'Sundry Creditors',
  'Sales Accounts',
  'Purchase Accounts',
  'Direct Expenses',
  'Indirect Expenses',
  'Direct Incomes',
  'Indirect Incomes',
  'Bank Accounts',
  'Cash-in-Hand',
  'Duties & Taxes',
  'Current Liabilities',
  'Current Assets',
  'Loans & Advances (Asset)',
  'Fixed Assets',
];

const x = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const amt = (n) => (Math.round(Number(n || 0) * 100) / 100).toFixed(2);
const norm = (s) => String(s || '').trim().toLowerCase();

// Educational mode only accepts the 1st, 2nd and 31st of a month.
export function tallyDate(iso, eduMode) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  if (!y || !m || !d) return '';
  let day = d;
  if (eduMode && !['01', '02', '31'].includes(d)) day = '01';
  return `${y}${m}${day}`;
}

export function ledgerXml(l) {
  const addr = [l.address, [l.city, l.pincode].filter(Boolean).join(' - ')].filter(Boolean).join('\n').split('\n').map((s) => s.trim()).filter(Boolean);
  const isParty = ['Sundry Debtors', 'Sundry Creditors'].includes(l.group);
  return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<LEDGER NAME="${x(l.name)}" ACTION="Create">
<NAME.LIST TYPE="String"><NAME>${x(l.name)}</NAME></NAME.LIST>
<PARENT>${x(l.group)}</PARENT>
${isParty ? '<ISBILLWISEON>Yes</ISBILLWISEON>\n' : ''}<AFFECTSSTOCK>No</AFFECTSSTOCK>
${addr.length ? `<ADDRESS.LIST TYPE="String">${addr.map((a) => `<ADDRESS>${x(a)}</ADDRESS>`).join('')}</ADDRESS.LIST>\n` : ''}${l.state ? `<LEDSTATENAME>${x(l.state)}</LEDSTATENAME>\n` : ''}${isParty ? '<COUNTRYNAME>India</COUNTRYNAME>\n' : ''}${l.pincode ? `<PINCODE>${x(l.pincode)}</PINCODE>\n` : ''}${l.contact ? `<LEDGERCONTACT>${x(l.contact)}</LEDGERCONTACT>\n` : ''}${l.phone ? `<LEDGERPHONE>${x(l.phone)}</LEDGERPHONE>\n<LEDGERMOBILE>${x(l.phone)}</LEDGERMOBILE>\n` : ''}${l.email ? `<EMAIL>${x(l.email)}</EMAIL>\n` : ''}${l.pan ? `<INCOMETAXNUMBER>${x(l.pan)}</INCOMETAXNUMBER>\n` : ''}</LEDGER>
</TALLYMESSAGE>`;
}

// entries: [{ ledger, amount (positive), dr: true|false, bill?: {name, type} }]
export function voucherXml({ type, date, number, reference, party, narration, entries, eduMode }) {
  const lines = entries
    .map(
      (e) => `<ALLLEDGERENTRIES.LIST>
<LEDGERNAME>${x(e.ledger)}</LEDGERNAME>
<ISDEEMEDPOSITIVE>${e.dr ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
<ISPARTYLEDGER>${e.ledger === party ? 'Yes' : 'No'}</ISPARTYLEDGER>
<AMOUNT>${e.dr ? '-' : ''}${amt(e.amount)}</AMOUNT>
${e.bill ? `<BILLALLOCATIONS.LIST><NAME>${x(e.bill.name)}</NAME><BILLTYPE>${x(e.bill.type || 'New Ref')}</BILLTYPE><AMOUNT>${e.dr ? '-' : ''}${amt(e.amount)}</AMOUNT></BILLALLOCATIONS.LIST>\n` : ''}</ALLLEDGERENTRIES.LIST>`
    )
    .join('\n');
  const d = tallyDate(date, eduMode);
  return `<TALLYMESSAGE xmlns:UDF="TallyUDF">
<VOUCHER VCHTYPE="${x(type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
<DATE>${d}</DATE>
<EFFECTIVEDATE>${d}</EFFECTIVEDATE>
<VOUCHERTYPENAME>${x(type)}</VOUCHERTYPENAME>
<VOUCHERNUMBER>${x(number)}</VOUCHERNUMBER>
${reference ? `<REFERENCE>${x(reference)}</REFERENCE>\n` : ''}${party ? `<PARTYLEDGERNAME>${x(party)}</PARTYLEDGERNAME>\n` : ''}<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
<ISINVOICE>No</ISINVOICE>
<NARRATION>${x(narration)}</NARRATION>
${lines}
</VOUCHER>
</TALLYMESSAGE>`;
}

export function envelope(company, messages) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
<HEADER>
<TALLYREQUEST>Import Data</TALLYREQUEST>
</HEADER>
<BODY>
<IMPORTDATA>
<REQUESTDESC>
<REPORTNAME>All Masters</REPORTNAME>
${company ? `<STATICVARIABLES><SVCURRENTCOMPANY>${x(company)}</SVCURRENTCOMPANY></STATICVARIABLES>\n` : ''}</REQUESTDESC>
<REQUESTDATA>
${messages.join('\n')}
</REQUESTDATA>
</IMPORTDATA>
</BODY>
</ENVELOPE>
`;
}

// Read ledger names (and groups) from a Tally masters export (List of Accounts / All Masters XML)
export function parseTallyLedgers(xmlText) {
  const out = [];
  const re = /<LEDGER\b[^>]*NAME="([^"]+)"[^>]*>([\s\S]*?)<\/LEDGER>/gi;
  let m;
  const unx = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#4;\s*/g, '').trim();
  while ((m = re.exec(xmlText))) {
    const parent = (m[2].match(/<PARENT[^>]*>([^<]*)<\/PARENT>/i) || [])[1] || '';
    out.push({ name: unx(m[1]), group: unx(parent) });
  }
  return out;
}

// ---------- turning Finance Module entries into Tally objects ----------

// What each entry needs in Tally: the ledgers it uses and the voucher itself.
export function planEntry(kind, rec, ctx) {
  const d = rec.data;
  const st = ctx.settings;
  const party = d.party_id ? ctx.partyById[d.party_id] : null;
  const partyName = party?.data.name || '';
  const ledgers = [];
  const partyLedger = (group) => party && ledgers.push({ name: partyName, group, address: party.data.address, city: party.data.city, state: party.data.state, pincode: party.data.pincode, phone: party.data.phone, email: party.data.email, pan: party.data.pan, contact: party.data.contact });
  const itemText = (items) => (items || []).map((i) => `${i.name}${i.desc ? ` (${i.desc})` : ''} ${Number(i.qty)} x ${Number(i.rate).toLocaleString('en-IN')}`).join('; ');
  const realDate = st.edu_mode && !['01', '02', '31'].includes(String(d.date).slice(8, 10)) ? ` [Actual date ${d.date.split('-').reverse().join('-')}]` : '';

  if (kind === 'fin_sale') {
    partyLedger('Sundry Debtors');
    const byLedger = {};
    for (const it of d.items || []) {
      const p = it.product_id ? ctx.productById[it.product_id] : null;
      const lg = p?.data.sales_ledger || st.sales_ledger;
      byLedger[lg] = (byLedger[lg] || 0) + Number(it.qty || 0) * Number(it.rate || 0);
    }
    Object.keys(byLedger).forEach((n) => ledgers.push({ name: n, group: 'Sales Accounts' }));
    const total = Object.values(byLedger).reduce((a, b) => a + b, 0);
    return {
      ledgers,
      voucher: {
        type: st.vch_sales || 'Sales',
        date: d.date,
        number: d.no,
        reference: d.no,
        party: partyName,
        narration: [d.narration, itemText(d.items) && `Items: ${itemText(d.items)}`].filter(Boolean).join(' | ') + realDate,
        entries: [{ ledger: partyName, amount: total, dr: true, bill: { name: d.no } }, ...Object.entries(byLedger).map(([l, a]) => ({ ledger: l, amount: a, dr: false }))],
      },
    };
  }
  if (kind === 'fin_purchase') {
    partyLedger('Sundry Creditors');
    const lg = d.ledger || st.purchase_ledger;
    const group = ctx.headGroup(lg) || 'Purchase Accounts';
    ledgers.push({ name: lg, group });
    const total = (d.items || []).reduce((a, i) => a + Number(i.qty || 0) * Number(i.rate || 0), 0);
    return {
      ledgers,
      voucher: {
        type: st.vch_purchase || 'Purchase',
        date: d.date,
        number: d.no,
        reference: d.bill_no || d.no,
        party: partyName,
        narration: [d.narration, d.bill_no && `Supplier bill ${d.bill_no}`, itemText(d.items) && `Items: ${itemText(d.items)}`].filter(Boolean).join(' | ') + realDate,
        entries: [{ ledger: lg, amount: total, dr: true }, { ledger: partyName, amount: total, dr: false, bill: { name: d.bill_no || d.no } }],
      },
    };
  }
  if (kind === 'fin_expense') {
    const head = d.head;
    ledgers.push({ name: head, group: d.group || ctx.headGroup(head) || 'Indirect Expenses' });
    let credit;
    let type;
    if (d.mode === 'Credit') {
      partyLedger('Sundry Creditors');
      credit = { ledger: partyName, amount: d.amount, dr: false, bill: { name: d.bill_no || d.no } };
      type = st.vch_journal || 'Journal';
    } else {
      const acc = d.mode === 'Bank' ? d.bank || st.bank_ledger : st.cash_ledger || 'Cash';
      ledgers.push({ name: acc, group: d.mode === 'Bank' ? 'Bank Accounts' : 'Cash-in-Hand' });
      credit = { ledger: acc, amount: d.amount, dr: false };
      type = st.vch_payment || 'Payment';
    }
    return {
      ledgers,
      voucher: {
        type,
        date: d.date,
        number: d.no,
        reference: d.bill_no || '',
        party: d.mode === 'Credit' ? partyName : '',
        narration: [d.narration, d.mode !== 'Credit' && partyName && `Paid to ${partyName}`, d.bill_no && `Bill ${d.bill_no}`].filter(Boolean).join(' | ') + realDate,
        entries: [{ ledger: head, amount: d.amount, dr: true }, credit],
      },
    };
  }
  return { ledgers: [], voucher: null };
}

// Build one XML for many entries: new ledgers first (once each), then vouchers.
export function buildXml(items, ctx, { masters = true, vouchers = true } = {}) {
  const known = new Set([...PREDEFINED_LEDGERS, ...(ctx.knownLedgers || [])].map(norm));
  const newLedgers = new Map();
  const vchs = [];
  for (const { kind, rec } of items) {
    const p = planEntry(kind, rec, ctx);
    for (const l of p.ledgers) if (l.name && !known.has(norm(l.name)) && !newLedgers.has(norm(l.name))) newLedgers.set(norm(l.name), l);
    if (p.voucher) vchs.push(p.voucher);
  }
  const msgs = [];
  if (masters) for (const l of newLedgers.values()) msgs.push(ledgerXml(l));
  if (vouchers) for (const v of vchs) msgs.push(voucherXml({ ...v, eduMode: !!ctx.settings.edu_mode }));
  return { xml: envelope(ctx.settings.tally_company, msgs), newLedgers: [...newLedgers.values()], vouchers: vchs };
}

export function downloadText(filename, text, type = 'application/xml') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}
