// HR calculations shared by the HR screens: attendance codes, leave balances, payroll (India).

export const CODES = {
  P: { label: 'Present', short: 'P', color: '#16a34a', bg: '#dcfce7', paid: 1 },
  A: { label: 'Absent', short: 'A', color: '#dc2626', bg: '#fee2e2', paid: 0 },
  HD: { label: 'Half day', short: 'HD', color: '#d97706', bg: '#fef3c7', paid: 0.5 },
  SL: { label: 'Sick leave', short: 'SL', color: '#7c3aed', bg: '#ede9fe', paid: 1, leave: true },
  PL: { label: 'Paid leave', short: 'PL', color: '#2563eb', bg: '#dbeafe', paid: 1, leave: true },
  EL: { label: 'Earned leave', short: 'EL', color: '#0891b2', bg: '#cffafe', paid: 1, leave: true },
  LWP: { label: 'Leave without pay', short: 'LWP', color: '#9f1239', bg: '#ffe4e6', paid: 0, leave: true },
  WO: { label: 'Weekly off', short: 'WO', color: '#64748b', bg: '#f1f5f9', paid: 1 },
  H: { label: 'Holiday', short: 'H', color: '#0f766e', bg: '#ccfbf1', paid: 1 },
};
export const MARK_CODES = ['P', 'A', 'HD', 'SL', 'PL', 'EL', 'LWP', 'WO', 'H'];
export const LEAVE_TYPES = ['SL', 'PL', 'EL', 'LWP'];

export const DEFAULT_SETTINGS = {
  company: 'AIMCOS',
  address: 'Vadodara, Gujarat',
  weekly_off: [0], // Sunday
  holidays: [],
  leave_quota: { SL: 7, PL: 12, EL: 15 },
  pf_rate: 12,
  pf_er_rate: 12,
  pf_ceiling: 25000, // EPF wage ceiling (raised from ₹15,000 to ₹25,000 from 17 Sep 2026)
  esi_limit: 21000,
  esi_emp: 0.75,
  esi_er: 3.25,
  pt_state: 'Gujarat',
  pt_slabs: [{ from: 0, tax: 0 }, { from: 12000, tax: 200 }], // Gujarat: nil up to ₹11,999; ₹200 from ₹12,000
  wage_min_pct: 50, // Labour Codes: wages (basic + DA) at least 50% of total pay
};

export function settingsOf(rec) {
  const d = rec?.data || {};
  return { ...DEFAULT_SETTINGS, ...d, leave_quota: { ...DEFAULT_SETTINGS.leave_quota, ...(d.leave_quota || {}) } };
}

export const pad = (n) => String(n).padStart(2, '0');
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function daysIn(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}
export const inr = (n, dec = 0) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });

// Default mark for a day with nothing entered
export function autoMark(month, day, st) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1, day);
  if ((st.weekly_off || [0]).includes(d.getDay())) return 'WO';
  if ((st.holidays || []).some((h) => h.date === `${month}-${pad(day)}`)) return 'H';
  return '';
}

// marks for one employee in one month: { '1': 'P', ... }
export function empMonthMarks(attRec, empId) {
  return attRec?.data?.marks?.[empId] || {};
}

export function summarize(month, marks, st, { upToDay } = {}) {
  const D = daysIn(month);
  const last = upToDay ? Math.min(D, upToDay) : D;
  const c = { P: 0, A: 0, HD: 0, SL: 0, PL: 0, EL: 0, LWP: 0, WO: 0, H: 0, unmarked: 0 };
  for (let d = 1; d <= D; d++) {
    const code = marks[d] || autoMark(month, d, st);
    if (!code) {
      if (d <= last) c.unmarked++;
      continue;
    }
    c[code] = (c[code] || 0) + 1;
  }
  return c;
}

// Paid days for payroll: unmarked working days count as present (shown as a warning)
export function paidDays(month, marks, st) {
  const D = daysIn(month);
  const c = summarize(month, marks, st);
  const unpaid = c.A + c.LWP + c.HD * 0.5;
  return { days: D, unpaid, paid: Math.max(0, D - unpaid), counts: c };
}

export function salaryOf(emp) {
  const s = emp?.data?.salary || {};
  const basic = Number(s.basic) || 0;
  const da = Number(s.da) || 0;
  const hra = Number(s.hra) || 0;
  const conv = Number(s.conveyance) || 0;
  const special = Number(s.special) || 0;
  const other = Number(s.other) || 0;
  return { basic, da, hra, conveyance: conv, special, other, gross: basic + da + hra + conv + special + other };
}

// Split a monthly gross into a Labour-Code-friendly structure
export function autoStructure(gross) {
  const g = Math.round(Number(gross) || 0);
  const basic = Math.round(g * 0.5);
  const hra = Math.round(basic * 0.4);
  const conveyance = g >= 15000 ? 1600 : 0;
  const special = Math.max(0, g - basic - hra - conveyance);
  return { basic, da: 0, hra, conveyance, special, other: 0 };
}

export function ptFor(gross, st) {
  const slabs = [...(st.pt_slabs || [])].sort((a, b) => a.from - b.from);
  let tax = 0;
  for (const s of slabs) if (gross >= s.from) tax = s.tax;
  return tax;
}

// One employee's payslip for a month
export function payslip(emp, month, attRec, st, extra = {}) {
  const sal = salaryOf(emp);
  const marks = empMonthMarks(attRec, emp.id);
  const pd = paidDays(month, marks, st);
  const f = pd.days ? pd.paid / pd.days : 0;
  const r = (v) => Math.round(v * f);
  const earn = { basic: r(sal.basic), da: r(sal.da), hra: r(sal.hra), conveyance: r(sal.conveyance), special: r(sal.special), other: r(sal.other) };
  const bonus = Number(extra.bonus) || 0;
  const earnedGross = Object.values(earn).reduce((a, b) => a + b, 0) + bonus;
  // "Wages" under the Labour Codes: basic + DA, but not less than 50% of total pay
  const wages = Math.max(earn.basic + earn.da, Math.round(((earnedGross - bonus) * (st.wage_min_pct || 50)) / 100));
  const pfOn = emp.data.pf_applicable !== false;
  const pfBase = Math.min(wages, Number(st.pf_ceiling) || 25000);
  const pf = pfOn ? Math.round((pfBase * (Number(st.pf_rate) || 12)) / 100) : 0;
  const pfEr = pfOn ? Math.round((pfBase * (Number(st.pf_er_rate) || 12)) / 100) : 0;
  const esiOn = emp.data.esi_applicable !== false && sal.gross <= (Number(st.esi_limit) || 21000);
  const esi = esiOn ? Math.ceil((earnedGross * (Number(st.esi_emp) || 0.75)) / 100) : 0;
  const esiEr = esiOn ? Math.ceil((earnedGross * (Number(st.esi_er) || 3.25)) / 100) : 0;
  const pt = earnedGross > 0 ? ptFor(earnedGross, st) : 0;
  const tds = Number(extra.tds) || 0;
  const advance = Number(extra.advance) || 0;
  const otherDed = Number(extra.other_ded) || 0;
  const totalDed = pf + esi + pt + tds + advance + otherDed;
  return {
    emp_id: emp.id,
    month,
    days: pd.days,
    paid_days: pd.paid,
    unpaid_days: pd.unpaid,
    counts: pd.counts,
    fixed: sal,
    earn: { ...earn, bonus },
    gross: earnedGross,
    wages,
    ded: { pf, esi, pt, tds, advance, other: otherDed },
    total_ded: totalDed,
    net: earnedGross - totalDed,
    employer: { pf: pfEr, esi: esiEr },
    ctc: earnedGross + pfEr + esiEr,
  };
}

export function leaveBalance(emp, year, attRecs, st) {
  const used = { SL: 0, PL: 0, EL: 0, LWP: 0 };
  attRecs
    .filter((a) => String(a.data.month || '').startsWith(String(year)))
    .forEach((a) => {
      const m = a.data.marks?.[emp.id] || {};
      Object.values(m).forEach((c) => {
        if (used[c] !== undefined) used[c]++;
      });
    });
  const q = st.leave_quota || {};
  return ['SL', 'PL', 'EL'].map((t) => ({ type: t, quota: Number(q[t]) || 0, used: used[t], left: (Number(q[t]) || 0) - used[t] })).concat([{ type: 'LWP', quota: null, used: used.LWP, left: null }]);
}

// Number to words (Indian system) for payslips
export function inWords(n) {
  n = Math.round(Number(n) || 0);
  if (n === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
  const three = (x) => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' + two(x % 100) : '') : two(x));
  const parts = [];
  const cr = Math.floor(n / 10000000);
  const lk = Math.floor((n % 10000000) / 100000);
  const th = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  if (cr) parts.push(two(cr) + ' Crore');
  if (lk) parts.push(two(lk) + ' Lakh');
  if (th) parts.push(two(th) + ' Thousand');
  if (rest) parts.push(three(rest));
  return parts.join(' ');
}

export function maskId(v, keep = 4) {
  const s = String(v || '').replace(/\s/g, '');
  if (!s) return '—';
  return s.length <= keep ? s : '•'.repeat(Math.min(8, s.length - keep)) + s.slice(-keep);
}
