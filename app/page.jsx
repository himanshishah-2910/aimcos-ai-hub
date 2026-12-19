'use client';
import Link from 'next/link';
import Shell, { useHub } from '@/components/Shell';

const SYSTEMS = [
  {
    href: '/mail',
    icon: '🎙️',
    title: 'Talking Mail Agent',
    desc: 'Talk to your Gmail. Read, summarise, write and send emails just by speaking.',
    grad: 'linear-gradient(135deg,#2563eb 0%,#7c3aed 100%)',
    tc: '#4f46e5',
    needs: ['ai', 'gmail'],
    tags: ['Voice', 'Gmail', 'EN · HI · GU'],
  },
  {
    href: '/interview',
    icon: '🧑‍💼',
    title: 'AI Interviewer',
    desc: 'Pick a role, auto-build a question bank and let AI take a live voice interview with a scored report.',
    grad: 'linear-gradient(135deg,#db2777 0%,#f97316 100%)',
    tc: '#e11d48',
    needs: ['ai'],
    tags: ['Voice', 'Question bank', 'Report'],
  },
  {
    href: '/calling',
    icon: '📞',
    title: 'AI Calling Agent',
    desc: 'Design a voice agent with a role, prompt and website knowledge, then run a live test call.',
    grad: 'linear-gradient(135deg,#059669 0%,#06b6d4 100%)',
    tc: '#0d9488',
    needs: ['ai'],
    tags: ['Like Retell / Vapi', 'Test call'],
  },
  {
    href: '/social',
    icon: '📣',
    title: 'Auto Posting & Marketing',
    desc: 'Upload one image, let AI write captions, and post to Instagram, LinkedIn and X at once via Buffer.',
    grad: 'linear-gradient(135deg,#2563eb 0%,#db2777 100%)',
    tc: '#7c3aed',
    needs: ['ai', 'buffer'],
    tags: ['Buffer', 'IG · LinkedIn · X', 'AI captions'],
  },
  {
    href: '/notebooks',
    icon: '🧠',
    title: 'AI Notebooks',
    desc: 'Upload Excel, PDF, Word or photos — chat with them, or turn them into dashboards, reports, mind maps and slides.',
    grad: 'linear-gradient(135deg,#4f46e5 0%,#0ea5e9 100%)',
    tc: '#4f46e5',
    needs: ['ai'],
    tags: ['Like NotebookLM', 'Dashboards', 'Mind map', 'PPT'],
  },
  {
    href: '/mom',
    icon: '🎙️',
    title: 'AI Minutes of Meeting',
    desc: 'Record a meeting on your phone — AI writes the MoM: summary, needs, concerns, who said what, action items. Mail it in one tap.',
    grad: 'linear-gradient(135deg,#be123c 0%,#7c3aed 100%)',
    tc: '#be123c',
    needs: ['ai'],
    tags: ['Record', 'MoM', 'Word · PDF · Mail'],
  },
  {
    href: '/screen',
    icon: '🖥️',
    title: 'AI Screen Helper',
    desc: 'Share your screen and talk — AI sees the problem and guides you step by step, in any app or tab.',
    grad: 'linear-gradient(135deg,#0f172a 0%,#6366f1 100%)',
    tc: '#4338ca',
    needs: ['ai'],
    tags: ['Screen share', 'Voice', 'Floating helper'],
  },
  {
    href: '/events',
    icon: '🎟️',
    title: 'Event Management',
    desc: 'Upload registrations, mark attendance at the door with one tap, and send thank-you and follow-up mails.',
    grad: 'linear-gradient(135deg,#0d9488 0%,#7c3aed 100%)',
    tc: '#0d9488',
    needs: ['gmail'],
    tags: ['Sheet upload', 'Attendance', 'Follow-ups'],
  },
  {
    href: '/leads',
    icon: '🎯',
    title: 'AI Lead Scraper',
    desc: 'Find companies from the internet with emails & phones, export to Excel and send mails in bulk.',
    grad: 'linear-gradient(135deg,#ea580c 0%,#eab308 100%)',
    tc: '#ea580c',
    needs: ['search', 'gmail'],
    tags: ['Search API', 'Excel', 'Bulk mail'],
  },
];

const SOON = [
  { icon: '💬', title: 'WhatsApp AI Agent', desc: 'Coming soon' },
];

function Readiness({ needs }) {
  const { ready } = useHub();
  const missing = needs.filter((n) => !ready[n]);
  if (!missing.length) return <span className="tile-go-chip">● Ready</span>;
  const names = { ai: 'OpenAI', gmail: 'Gmail', search: 'Search', buffer: 'Buffer' };
  return <span className="tile-go-chip warn">⚠ Add {missing.map((m) => names[m]).join(' + ')} in Settings</span>;
}

function Dashboard() {
  const { user, ready } = useHub();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <>
      <section className="hero">
        <div className="hero-orbs" />
        <h1>
          {greet}, {user === 'admin' ? 'AIMCOS Team' : user} 👋
        </h1>
        <p>Choose an AI system below — each one runs live, right here.</p>
        <div className="hero-stats">
          <span>{ready.ai ? '🟢' : '🟠'} AI Brain</span>
          <span>{ready.voice ? '🟢' : '🟠'} Voice</span>
          <span>{ready.gmail ? '🟢' : '🟠'} Gmail</span>
          <span>{ready.searchKey ? '🟢' : '🟡'} Lead Search {ready.searchKey ? '' : '(free mode)'}</span>
        </div>
      </section>
      <div className="tiles">
        {SYSTEMS.map((s, i) => (
          <Link key={s.href} href={s.href} className="tile" style={{ background: s.grad, '--tc': s.tc, animationDelay: `${i * 70}ms` }}>
            <div style={{ position: 'relative', zIndex: 1 }}>
              <div className="tile-icon">{s.icon}</div>
              <h2 style={{ marginTop: 20 }}>{s.title}</h2>
              <p>{s.desc}</p>
            </div>
            <div className="tile-foot">
              <div className="tile-badges">
                <Readiness needs={s.needs} />
                {s.tags.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
              <span className="tile-go">Open →</span>
            </div>
          </Link>
        ))}
        {SOON.map((s) => (
          <div key={s.title} className="tile soon">
            <div>
              <div className="tile-icon">{s.icon}</div>
              <h2 style={{ marginTop: 20 }}>{s.title}</h2>
              <p style={{ color: 'var(--muted)' }}>{s.desc}</p>
            </div>
          </div>
        ))}
      </div>
      <style>{`
        .tile-go-chip{background:#fff !important;color:#047857;padding:6px 12px;border-radius:999px;font-size:.85rem;font-weight:800}
        .tile-go-chip.warn{color:#b45309}
      `}</style>
    </>
  );
}

export default function Page() {
  return (
    <Shell showLang={false}>
      <Dashboard />
    </Shell>
  );
}
