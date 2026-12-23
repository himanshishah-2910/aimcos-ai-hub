import { api, rpc, json, body, httpError } from '@/lib/server';

export const dynamic = 'force-dynamic';

const CATS = ['Salary & payments', 'Leave & attendance', 'Workplace behaviour', 'Harassment', 'Manager / team', 'Work environment & safety', 'Facilities', 'Policy', 'Other'];

async function hrPass(ctx) {
  const s = await ctx.settings();
  return String(s.hr_grv_pass || '123456');
}
async function checkPass(ctx, pass) {
  if (String(pass || '') !== (await hrPass(ctx))) throw httpError('Wrong HR password', 403);
}
const list = (ctx) => rpc('ah_rec_list', { t: ctx.token, k: 'hr_grievance', lim: 3000 }).then((x) => x || []);

export const POST = api(async (req, ctx) => {
  const b = await body(req);
  const op = b.op;

  // Employees: submit a grievance (no password). Returns only the ticket number.
  if (op === 'submit') {
    const emp = String(b.emp_id || '');
    const statement = String(b.statement || '').trim();
    if (!emp || statement.length < 10) throw httpError('Select your name and describe the problem (at least 10 characters)', 400);
    const items = await list(ctx);
    const max = items.reduce((m, x) => Math.max(m, parseInt(String(x.data.ticket || '').replace(/\D/g, ''), 10) || 0), 0);
    const ticket = `GRV-${String(max + 1).padStart(4, '0')}`;
    const now = new Date().toISOString();
    await rpc('ah_rec_save', {
      t: ctx.token,
      k: 'hr_grievance',
      rid: null,
      d: {
        ticket,
        emp_id: emp,
        emp_name: String(b.emp_name || ''),
        dept: String(b.dept || ''),
        category: CATS.includes(b.category) ? b.category : 'Other',
        subject: String(b.subject || '').slice(0, 160),
        statement: statement.slice(0, 5000),
        anonymous: !!b.anonymous,
        priority: ['Low', 'Medium', 'High', 'Urgent'].includes(b.priority) ? b.priority : 'Medium',
        status: 'Open',
        date: now,
        updates: [{ date: now, status: 'Open', note: 'Grievance submitted by employee' }],
      },
    });
    return json({ ticket });
  }

  // Employee: check status of own ticket (status only, no details)
  if (op === 'status') {
    const x = (await list(ctx)).find((r) => r.data.ticket === String(b.ticket || '').toUpperCase().trim());
    if (!x) throw httpError('Ticket not found', 404);
    return json({ ticket: x.data.ticket, status: x.data.status, date: x.data.date, resolved_on: x.data.resolved_on || null });
  }

  // HR only from here
  await checkPass(ctx, b.pass);
  if (op === 'list') return json({ items: await list(ctx) });
  if (op === 'update') {
    const items = await list(ctx);
    const x = items.find((r) => r.id === b.id);
    if (!x) throw httpError('Ticket not found', 404);
    const d = { ...x.data };
    const now = new Date().toISOString();
    if (b.status) d.status = b.status;
    if (b.priority) d.priority = b.priority;
    if (b.assigned_to !== undefined) d.assigned_to = b.assigned_to;
    d.updates = [...(d.updates || []), { date: b.date ? new Date(b.date).toISOString() : now, status: d.status, note: String(b.note || '').slice(0, 3000), by: 'HR' }];
    if (['Resolved', 'Closed'].includes(d.status) && !d.resolved_on) d.resolved_on = b.date ? new Date(b.date).toISOString() : now;
    if (!['Resolved', 'Closed'].includes(d.status)) d.resolved_on = null;
    if (b.resolution !== undefined) d.resolution = String(b.resolution).slice(0, 3000);
    const item = await rpc('ah_rec_save', { t: ctx.token, k: 'hr_grievance', rid: x.id, d });
    return json({ item });
  }
  if (op === 'delete') {
    await rpc('ah_rec_delete', { t: ctx.token, rid: b.id });
    return json({ ok: true });
  }
  if (op === 'set_pass') {
    const np = String(b.new_pass || '');
    if (np.length < 4) throw httpError('New password must have at least 4 characters', 400);
    await rpc('ah_set_settings', { t: ctx.token, s: { hr_grv_pass: np } });
    return json({ ok: true });
  }
  throw httpError('Unknown action', 400);
});
