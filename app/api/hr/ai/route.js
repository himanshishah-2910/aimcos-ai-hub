import { api, json, body, httpError } from '@/lib/server';
import { chatJSON, LANG_NAMES } from '@/lib/ai';

export const maxDuration = 120;

const clip = (s, n = 4000) => String(s || '').slice(0, n);

export const POST = api(async (req, ctx) => {
  const b = await body(req);
  const s = await ctx.settings();
  const lang = LANG_NAMES[b.lang] || 'English';
  const company = clip(b.company || s.company_name || 'the company', 120);

  // ---------- KRA / KPI for a job role ----------
  if (b.op === 'kra') {
    if (!b.title) throw httpError('Job title is required', 400);
    const out = await chatJSON(
      s,
      `You are a senior HR consultant in India who designs Key Result Areas (KRA) and Key Performance Indicators (KPI).
Write practical, measurable KRAs for the given job role at ${company}. 4-7 KRAs whose weightages add up to exactly 100.
Each KRA has 2-4 KPIs that are SMART: a clear measure, a target, and how often it is reviewed. Use Indian business context (₹, GST, etc.) where relevant.
Write in ${lang}. Return JSON:
{"summary":"one line role purpose","kras":[{"area":"...","weight":25,"description":"one line","kpis":[{"kpi":"...","target":"...","measure":"how it is measured / data source","frequency":"Monthly"}]}],"competencies":["key skills / behaviours"]}`,
      `Department: ${clip(b.dept, 100)}\nJob title: ${clip(b.title, 120)}\nJob description: ${clip(b.jd, 3000) || '-'}\n${b.context ? `Extra context / instructions from HR (follow them): ${clip(b.context, 2000)}\n` : ''}${b.current ? `Current KRAs to improve (keep what is good): ${clip(JSON.stringify(b.current), 6000)}` : ''}`,
      { temperature: 0.4, max_tokens: 3000 }
    );
    const kras = Array.isArray(out.kras) ? out.kras : [];
    // make weights add to 100
    const tot = kras.reduce((a, k) => a + (Number(k.weight) || 0), 0);
    if (kras.length && tot !== 100) {
      let acc = 0;
      kras.forEach((k, i) => {
        k.weight = i === kras.length - 1 ? 100 - acc : Math.round(((Number(k.weight) || 1) / (tot || kras.length)) * 100);
        acc += k.weight;
      });
    }
    return json({ ...out, kras });
  }

  // ---------- Training module ----------
  if (b.op === 'training') {
    if (!b.topic) throw httpError('Topic is required', 400);
    const nMcq = Math.min(15, Math.max(3, parseInt(b.mcq, 10) || 8));
    const nl = parseInt(b.long, 10);
    const nLong = Math.min(5, Math.max(0, Number.isFinite(nl) ? nl : 2));
    const out = await chatJSON(
      s,
      `You are an expert corporate trainer in India. Create an engaging, practical training module for employees of ${company}.
Make it specific to the job role and department given. Use simple language, real workplace examples, do's and don'ts.
Write in ${lang}. Return JSON:
{"title":"...","objective":"one line","duration_min":30,
 "sections":[{"heading":"...","content":"2-4 short paragraphs, plain text","key_points":["..."],"example":"a short real-life workplace example","tip":"one practical tip"}],
 "mcq":[{"q":"...","options":["A","B","C","D"],"answer":0,"explain":"why"}],
 "long":[{"q":"...","ideal":"key points a good answer must cover","marks":10}],
 "summary":["3-5 takeaways"]}
Make 4-6 sections, exactly ${nMcq} MCQs (answer = index 0-3 of the correct option; vary the position of the correct answer), and exactly ${nLong} long-answer questions.`,
      `Topic: ${clip(b.topic, 300)}\nDepartment: ${clip(b.dept, 100) || '-'}\nJob role: ${clip(b.role, 120) || 'all employees'}\nLevel: ${clip(b.level, 40) || 'Basic'}\n${b.context ? `Extra instructions (follow them): ${clip(b.context, 2000)}` : ''}`,
      { temperature: 0.5, max_tokens: 6000 }
    );
    out.mcq = (out.mcq || []).filter((m) => m?.q && Array.isArray(m.options) && m.options.length >= 2).map((m) => ({ ...m, answer: Math.min(m.options.length - 1, Math.max(0, Number(m.answer) || 0)) }));
    out.long = (out.long || []).filter((m) => m?.q).map((m) => ({ ...m, marks: Number(m.marks) || 10 }));
    return json(out);
  }

  // ---------- Grade long answers + analysis ----------
  if (b.op === 'grade') {
    const longs = Array.isArray(b.long) ? b.long : [];
    const out = await chatJSON(
      s,
      `You are a fair corporate trainer grading an employee's training test. Grade each long answer against the ideal points (partial credit allowed, 0 to the question's marks).
Then write a short, encouraging but honest analysis of the whole attempt, using the MCQ result too.
Write in ${lang}. Return JSON:
{"long":[{"score":7,"feedback":"one or two lines"}],
 "analysis":{"level":"Excellent | Good | Average | Needs improvement","strengths":["..."],"gaps":["..."],"recommendation":"what to study / do next in 1-2 lines"}}`,
      `Training: ${clip(b.title, 200)}\nEmployee: ${clip(b.emp, 100)} (${clip(b.role, 100) || '-'})\nMCQ: ${Number(b.mcq_correct) || 0} correct of ${Number(b.mcq_total) || 0}. Wrong on: ${clip((b.mcq_wrong || []).join(' | '), 1500) || 'none'}\n\nLong answers:\n${longs
        .map((l, i) => `Q${i + 1} (${l.marks} marks): ${clip(l.q, 400)}\nIdeal points: ${clip(l.ideal, 800)}\nEmployee's answer: ${clip(l.answer, 2000) || '(blank)'}`)
        .join('\n\n')}`,
      { temperature: 0.2, max_tokens: 2000 }
    );
    out.long = longs.map((l, i) => ({ score: Math.min(l.marks, Math.max(0, Number(out.long?.[i]?.score) || 0)), feedback: out.long?.[i]?.feedback || '' }));
    return json(out);
  }

  // ---------- SOP ----------
  if (b.op === 'sop') {
    if (!b.title) throw httpError('SOP title is required', 400);
    const out = await chatJSON(
      s,
      `You write clear Standard Operating Procedures (SOP) for Indian companies like ${company}.
Write a practical SOP for the department / role / process given: who does what, in which order, with which tool, and by when.
Keep steps short and action-based (start with a verb). Include checks, records to keep and escalation.
Write in ${lang}. Return JSON:
{"title":"...","purpose":"...","scope":"...","responsibilities":[{"role":"...","duty":"..."}],
 "steps":[{"heading":"stage name","items":["step 1","step 2"],"owner":"role","timeline":"e.g. within 2 hours"}],
 "records":["documents / CRM entries to keep"],"kpis":["how we know the SOP is followed"],"escalation":"..."}`,
      `Department: ${clip(b.dept, 100)}\nJob role: ${clip(b.role, 120) || 'whole department'}\nSOP title / process: ${clip(b.title, 200)}\n${b.context ? `How the company does it / instructions (follow them closely): ${clip(b.context, 3000)}\n` : ''}${b.current ? `Current SOP to revise (keep what is good, apply the instructions): ${clip(JSON.stringify(b.current), 8000)}` : ''}`,
      { temperature: 0.3, max_tokens: 4000 }
    );
    return json(out);
  }

  // ---------- JD from title ----------
  if (b.op === 'jd') {
    const out = await chatJSON(
      s,
      `Write a concise job description for an Indian company. Write in ${lang}. Return JSON {"jd":"6-10 lines of plain text: purpose, main duties, skills, qualification"}`,
      `Department: ${clip(b.dept, 100)}\nJob title: ${clip(b.title, 120)}`,
      { temperature: 0.4, max_tokens: 800 }
    );
    return json(out);
  }

  throw httpError('Unknown action', 400);
});
