'use client';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const arr = (a) => (Array.isArray(a) ? a.filter((x) => x && String(x).trim()) : []);

export function meetingDate(m) {
  const d = new Date(m.date || m.created_at || Date.now());
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function durationText(ms) {
  const m = Math.round((ms || 0) / 60000);
  if (m < 1) return '< 1 min';
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

export function fileBase(m) {
  const d = new Date(m.date || Date.now()).toISOString().slice(0, 10);
  return `MoM ${d} ${(m.client || m.title || 'Meeting').replace(/[^\p{L}\p{N} _-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50)}`.trim();
}

// Sections in display order, shared by screen, Word, PDF and e-mail
export function sections(mom, us = 'AIMCOS') {
  const a = mom.analysis || {};
  return [
    { key: 'summary', title: 'Summary', text: mom.summary },
    { key: 'story', title: 'Storyline — how the meeting went', story: (mom.storyline || []).filter((x) => x?.text) },
    { key: 'purpose', title: 'Purpose', text: mom.purpose },
    { key: 'participants', title: 'Participants', list: arr(mom.participants) },
    { key: 'analysis', title: 'Analysis', grid: [['Needs', arr(a.needs)], ['Interests', arr(a.interests)], ['Concerns', arr(a.concerns)], ['Expectations', arr(a.expectations)]] },
    { key: 'sides', title: 'Who said what', grid: [['Client', arr(mom.client_points)], [`Us (${us})`, arr(mom.our_points)]] },
    { key: 'direction', title: 'Direction & outcome', text: mom.direction },
    { key: 'discussion', title: 'Discussion', topics: (mom.discussion || []).filter((t) => t?.topic) },
    { key: 'decisions', title: 'Decisions', list: arr(mom.decisions) },
    { key: 'actions', title: 'Action items', actions: (mom.action_items || []).filter((x) => x?.task) },
    { key: 'open', title: 'Open questions', list: arr(mom.open_questions) },
    { key: 'next', title: 'Next meeting', text: mom.next_meeting },
  ].filter((s) => s.text || s.list?.length || s.topics?.length || s.actions?.length || s.story?.length || s.grid?.some(([, l]) => l.length));
}

export function phaseLabel(x) {
  const a = Number.isFinite(+x.from_min) && x.from_min !== '' ? +x.from_min : null;
  const b = Number.isFinite(+x.to_min) && x.to_min !== '' ? +x.to_min : null;
  return `${x.phase || 'Part'}${a !== null && b !== null ? ` (${a}–${b} min)` : ''}`;
}

export function momHtml(m, us = 'AIMCOS', { intro = '' } = {}) {
  const mom = m.mom || {};
  const H = (t) => `<h2 style="font-size:17px;color:#5b21b6;margin:22px 0 8px;border-bottom:2px solid #ede9fe;padding-bottom:4px">${esc(t)}</h2>`;
  const ul = (l) => `<ul style="margin:4px 0 0;padding-left:20px">${l.map((x) => `<li style="margin:3px 0">${esc(x)}</li>`).join('')}</ul>`;
  let body = '';
  for (const s of sections(mom, us)) {
    body += H(s.title);
    if (s.text) body += `<p style="margin:0">${esc(s.text)}</p>`;
    if (s.list) body += ul(s.list);
    if (s.grid)
      body += `<table style="width:100%;border-collapse:collapse"><tr>${s.grid
        .filter(([, l]) => l.length)
        .map(([h, l]) => `<td style="vertical-align:top;padding:8px 10px;border:1px solid #e5e7eb;width:${Math.floor(100 / s.grid.length)}%"><b>${esc(h)}</b>${ul(l)}</td>`)
        .join('')}</tr></table>`;
    if (s.story) body += `<div style="border-left:3px solid #c4b5fd;padding-left:14px">${s.story.map((x) => `<p style="margin:6px 0"><b style="color:#7c3aed">${esc(phaseLabel(x))}</b> — ${esc(x.text)}</p>`).join('')}</div>`;
    if (s.topics) body += s.topics.map((t) => `<p style="margin:10px 0 2px"><b>${esc(t.topic)}</b></p>${ul(arr(t.points))}`).join('');
    if (s.actions)
      body += `<table style="width:100%;border-collapse:collapse"><tr style="background:#f5f3ff"><th style="text-align:left;padding:6px 8px;border:1px solid #e5e7eb">Task</th><th style="text-align:left;padding:6px 8px;border:1px solid #e5e7eb">Owner</th><th style="text-align:left;padding:6px 8px;border:1px solid #e5e7eb">Due</th></tr>${s.actions
        .map((x) => `<tr><td style="padding:6px 8px;border:1px solid #e5e7eb">${esc(x.task)}</td><td style="padding:6px 8px;border:1px solid #e5e7eb">${esc(x.owner || '')}</td><td style="padding:6px 8px;border:1px solid #e5e7eb">${esc(x.due || '')}</td></tr>`)
        .join('')}</table>`;
  }
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14.5px;line-height:1.55;color:#1f2937;max-width:760px">
${intro ? `<p style="margin:0 0 16px">${esc(intro).replace(/\n/g, '<br>')}</p>` : ''}
<h1 style="font-size:22px;margin:0;color:#111827">Minutes of Meeting — ${esc(mom.title || m.title || 'Meeting')}</h1>
<p style="margin:4px 0 0;color:#6b7280">${esc(meetingDate(m))}${m.client ? ` · With: ${esc(m.client)}` : ''}${m.duration_ms ? ` · ${esc(durationText(m.duration_ms))}` : ''}</p>
${body}
</div>`;
}

export function momText(m, us = 'AIMCOS') {
  const mom = m.mom || {};
  const out = [`MINUTES OF MEETING — ${mom.title || m.title || 'Meeting'}`, `${meetingDate(m)}${m.client ? ` · With: ${m.client}` : ''}`, ''];
  for (const s of sections(mom, us)) {
    out.push(s.title.toUpperCase());
    if (s.text) out.push(s.text);
    if (s.list) s.list.forEach((x) => out.push(`- ${x}`));
    if (s.grid) s.grid.filter(([, l]) => l.length).forEach(([h, l]) => { out.push(`${h}:`); l.forEach((x) => out.push(`  - ${x}`)); });
    if (s.story) s.story.forEach((x) => out.push(`- ${phaseLabel(x)}: ${x.text}`));
    if (s.topics) s.topics.forEach((t) => { out.push(`${t.topic}:`); arr(t.points).forEach((x) => out.push(`  - ${x}`)); });
    if (s.actions) s.actions.forEach((x) => out.push(`- ${x.task}${x.owner ? ` — ${x.owner}` : ''}${x.due ? ` — ${x.due}` : ''}`));
    out.push('');
  }
  return out.join('\n');
}

export async function momDocxBlob(m, us = 'AIMCOS') {
  const d = await import('docx');
  const { Document, Packer, Paragraph, HeadingLevel, TextRun, Table, TableRow, TableCell, WidthType } = d;
  const mom = m.mom || {};
  const h = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, color: '5B21B6' })], spacing: { before: 260, after: 100 } });
  const p = (t, o = {}) => new Paragraph({ children: [new TextRun({ text: String(t), size: 22, ...o })], spacing: { after: 100 } });
  const b = (t) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: String(t), size: 22 })] });
  const cell = (children, shade) => new TableCell({ children, shading: shade ? { fill: shade } : undefined, margins: { top: 80, bottom: 80, left: 100, right: 100 } });
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: `Minutes of Meeting — ${mom.title || m.title || 'Meeting'}`, bold: true })] }),
    p(`${meetingDate(m)}${m.client ? ` · With: ${m.client}` : ''}${m.duration_ms ? ` · ${durationText(m.duration_ms)}` : ''}`, { color: '6B7280' }),
  ];
  for (const s of sections(mom, us)) {
    children.push(h(s.title));
    if (s.text) children.push(p(s.text));
    if (s.list) s.list.forEach((x) => children.push(b(x)));
    if (s.grid) {
      const g = s.grid.filter(([, l]) => l.length);
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: g.map(([t, l]) => cell([p(t, { bold: true }), ...l.map(b)])) })] }), p(''));
    }
    if (s.story) s.story.forEach((x) => children.push(new Paragraph({ children: [new TextRun({ text: phaseLabel(x) + ' — ', bold: true, color: '7C3AED', size: 22 }), new TextRun({ text: x.text, size: 22 })], spacing: { after: 100 } })));
    if (s.topics) s.topics.forEach((t) => { children.push(p(t.topic, { bold: true })); arr(t.points).forEach((x) => children.push(b(x))); });
    if (s.actions)
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: ['Task', 'Owner', 'Due'].map((t) => cell([p(t, { bold: true })], 'EDE9FE')) }),
            ...s.actions.map((x) => new TableRow({ children: [x.task, x.owner || '', x.due || ''].map((t) => cell([p(t)])) })),
          ],
        }),
        p('')
      );
  }
  const doc = new Document({ creator: us, title: 'Minutes of Meeting', sections: [{ children }] });
  return Packer.toBlob(doc);
}

export function printPdf(m, us) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('Allow pop-ups to save the PDF');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(fileBase(m))}</title><style>@page{margin:16mm}body{margin:0}</style></head><body>${momHtml(m, us)}<script>setTimeout(()=>{print()},300)</script></body></html>`);
  w.document.close();
}

export function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}
