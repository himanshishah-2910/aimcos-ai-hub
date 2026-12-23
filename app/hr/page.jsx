'use client';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { HRProvider } from '@/components/hr/common';
import Overview from '@/components/hr/Overview';
import Masters from '@/components/hr/Masters';
import Attendance from '@/components/hr/Attendance';
import Salary from '@/components/hr/Salary';
import Roles from '@/components/hr/Roles';
import Training from '@/components/hr/Training';
import Grievance from '@/components/hr/Grievance';
import Sops from '@/components/hr/Sops';
import Reports from '@/components/hr/Reports';
import HRSettings from '@/components/hr/HRSettings';

const TABS = [
  ['overview', '🏠', 'Overview'],
  ['masters', '👥', 'Employees & Departments'],
  ['attendance', '✅', 'Attendance & Leave'],
  ['salary', '💰', 'Salary'],
  ['kra', '🎯', 'KRA / KPI'],
  ['training', '🎓', 'Training'],
  ['grievance', '🎫', 'Grievances'],
  ['sop', '📘', 'SOPs'],
  ['reports', '📑', 'Reports'],
  ['settings', '⚙', 'HR Settings'],
];

function HR() {
  const [tab, setTab] = useState('overview');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && TABS.some((x) => x[0] === t)) setTab(t);
  }, []);
  const go = (t) => {
    setTab(t);
    window.history.replaceState(null, '', `/hr?tab=${t}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <HRProvider>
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
        {tab === 'masters' && <Masters />}
        {tab === 'attendance' && <Attendance />}
        {tab === 'salary' && <Salary />}
        {tab === 'kra' && <Roles />}
        {tab === 'training' && <Training />}
        {tab === 'grievance' && <Grievance />}
        {tab === 'sop' && <Sops />}
        {tab === 'reports' && <Reports />}
        {tab === 'settings' && <HRSettings />}
      </div>
    </HRProvider>
  );
}

export default function Page() {
  return (
    <Shell title="HR Management System" icon="🧑‍💼" color="hr" showLang={false} wide>
      <HR />
    </Shell>
  );
}
