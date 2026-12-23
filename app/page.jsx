'use client';
import Link from 'next/link';
import Shell from '@/components/Shell';

// Each system: soft background, border and a strong colour for the left edge
const SYSTEMS = [
  { href: '/finance', icon: '💼', title: 'Finance Module', desc: 'Sales, purchase, expense, quotations → Tally XML', c: ['#f0fdf4', '#bbf7d0', '#15803d'] },
  { href: '/hr', icon: '🧑‍💼', title: 'HR Management System', desc: 'Employees, attendance, salary, KRA, training, grievances, SOPs', c: ['#ecfeff', '#a5f3fc', '#0e7490'] },
  { href: '/mail', icon: '✉️', title: 'Talking Mail Agent', desc: 'Read, write & send mail by voice', c: ['#eff6ff', '#bfdbfe', '#2563eb'] },
  { href: '/interview', icon: '👤', title: 'AI Interviewer', desc: 'Voice interview + score report', c: ['#eef2ff', '#c7d2fe', '#4f46e5'] },
  { href: '/calling', icon: '📞', title: 'AI Calling Agent', desc: 'Receptionist / sales test calls', c: ['#f0f9ff', '#bae6fd', '#0284c7'] },
  { href: '/mom', icon: '📝', title: 'Minutes of Meeting', desc: 'Record → MoM → mail', c: ['#fff1f2', '#fecdd3', '#e11d48'] },
  { href: '/screen', icon: '🖥️', title: 'Screen Helper', desc: 'Share screen, AI guides you', c: ['#f0fdfa', '#99f6e4', '#0d9488'] },
  { href: '/notebooks', icon: '📚', title: 'AI Notebooks', desc: 'Chat, dashboard, PPT from files', c: ['#f5f3ff', '#ddd6fe', '#7c3aed'] },
  { href: '/events', icon: '🎟️', title: 'Event Management', desc: 'Registrations, attendance, mails', c: ['#fffbeb', '#fde68a', '#d97706'] },
  { href: '/social', icon: '📣', title: 'Auto Posting', desc: 'Post to Instagram, LinkedIn, X', c: ['#f0fdf4', '#bbf7d0', '#16a34a'] },
  { href: '/leads', icon: '🎯', title: 'Lead Scraper', desc: 'Find leads, send mails', c: ['#fef2f2', '#fecaca', '#dc2626'] },
];

function Dashboard() {
  return (
    <div className="dash">
      <h1 className="dash-h">AI Systems</h1>
      <p className="dash-sub">Choose a system to open it.</p>
      <div className="dash-grid">
        {SYSTEMS.map((s) => (
          <Link key={s.href} href={s.href} className="dash-tab" style={{ '--tb': s.c[0], '--tl': s.c[1], '--ta': s.c[2] }}>
            <span className="dash-ic">{s.icon}</span>
            <span className="dash-tx">
              <b>{s.title}</b>
              <small>{s.desc}</small>
            </span>
            <span className="dash-go">›</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Shell showLang={false}>
      <Dashboard />
    </Shell>
  );
}
