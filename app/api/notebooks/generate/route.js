import { api, json, body, httpError } from '@/lib/server';
import { chat, LANG_NAMES } from '@/lib/ai';
import { loadContent, loadTables, gatherText, profileTables, requireNotebook } from '@/lib/nb';

export const maxDuration = 120;

async function ask(s, system, user, max_tokens = 6000) {
  const m = await chat(
    s,
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    { json: true, temperature: 0.4, max_tokens }
  );
  try {
    return JSON.parse(m.content);
  } catch {
    throw httpError('The AI answer was cut off or unreadable — try again with fewer sources selected', 502);
  }
}

const REPORT_STYLES = {
  briefing: 'a briefing document: main themes, most important facts and quotes, and conclusions',
  executive: 'a 1-page executive summary for decision makers: key findings, numbers, risks and recommendations',
  detailed: 'a detailed, well-structured report covering every important part of the sources',
  study_guide: 'a study guide: key concepts explained simply, important terms with definitions, and 8-10 review questions with answers',
  faq: 'a FAQ: the 10-15 most likely questions a reader would ask, each answered from the sources',
};

export const POST = api(async (req, ctx) => {
  const { nb, ids, type, options = {} } = await body(req);
  requireNotebook(nb);
  const s = await ctx.settings();
  const langName = LANG_NAMES[options.lang] || 'English';
  const extra = options.instructions ? `\nUser's extra instructions: ${options.instructions}` : '';
  const ground = 'Use ONLY the sources below. Do not add outside facts. Keep numbers exactly as in the sources.';

  if (type === 'dashboard') {
    const tables = await loadTables(ctx.token, nb, ids);
    if (tables.length) {
      const profile = profileTables(tables);
      const spec = await ask(
        s,
        'You are a senior data analyst who designs clear, insightful business dashboards. Return only JSON.',
        `Design an interactive dashboard for this spreadsheet data.${extra}
DATA PROFILE (columns with types and stats; samples are the first rows):
${JSON.stringify(profile).slice(0, 60000)}
Return JSON:
{"title":"...","subtitle":"one line",
 "kpis":[{"label":"...","source":"source name","table":"table name","column":"numeric column or null for row count","agg":"sum|avg|count|min|max|distinct","format":"number|currency|percent"}],
 "charts":[{"title":"...","type":"bar|hbar|line|pie|doughnut","source":"...","table":"...","x":"category or date column","y":"numeric column or null for count","agg":"sum|avg|count|max|min","bucket":"none|month|year","top":10,"why":"one line: what this chart shows"}],
 "filters":["2-4 category columns with few distinct values that are useful to filter by"],
 "insights":["5-7 specific insights with numbers taken from the profile stats"]}
Rules: 4-6 KPIs, 4-6 charts, use only real column names exactly as given; line charts only for date/time x; pie/doughnut only when x has <= 8 distinct values; use "${langName}" for titles and insights.`,
        4000
      );
      return json({ mode: 'table', spec });
    }
    const content = await loadContent(ctx.token, nb, ids);
    const text = gatherText(content, 120000);
    const spec = await ask(
      s,
      'You extract numbers and facts from documents and design a visual dashboard. Return only JSON.',
      `Read the sources and build a dashboard of the important numbers, facts and comparisons they contain.${extra}
${ground}
Return JSON:
{"title":"...","subtitle":"one line",
 "kpis":[{"label":"...","value":"number or short text exactly from the source","note":"short context"}],
 "charts":[{"title":"...","type":"bar|hbar|line|pie|doughnut","data":[{"label":"...","value":123}],"why":"what it shows"}],
 "insights":["5-7 key points with numbers from the sources"],
 "timeline":[{"date":"...","event":"..."}]}
Use 3-6 KPIs and 2-5 charts only if the sources really contain those numbers (no invented data; leave charts empty if there are no numbers). Timeline only if dates exist. Language: ${langName}.
SOURCES:
${text}`,
      5000
    );
    return json({ mode: 'text', spec });
  }

  const content = await loadContent(ctx.token, nb, ids);
  if (!content.length) throw httpError('Add at least one source first', 400);

  if (type === 'overview') {
    const text = gatherText(content, 60000);
    const d = await ask(
      s,
      'You summarise documents for a notebook app. Return only JSON.',
      `${ground}
Return JSON: {"title":"a short notebook title (max 6 words)","summary":"3-5 sentence overview of what the sources contain","topics":["6-10 key topics"],"questions":["4 interesting questions a user could ask, answerable from the sources"]}
Write in the main language of the sources.
SOURCES:
${text}`,
      1500
    );
    return json(d);
  }

  if (type === 'report') {
    const style = REPORT_STYLES[options.style] || REPORT_STYLES.briefing;
    const text = gatherText(content, 160000);
    const d = await ask(
      s,
      'You are an expert analyst and writer who produces polished, well-structured reports. Return only JSON.',
      `Write ${style}. Language: ${langName}.${extra}
${ground}
Return JSON:
{"title":"...","subtitle":"one line",
 "executive_summary":"one strong paragraph",
 "sections":[{"heading":"...","paragraphs":["..."],"bullets":["..."],"table":{"columns":["..."],"rows":[["..."]]}}],
 "key_takeaways":["..."],
 "qa":[{"q":"...","a":"..."}]}
Use "table" only when the sources contain tabular facts (otherwise omit it). Use "qa" for FAQ and study guide styles (otherwise an empty array). 4-8 sections.
SOURCES:
${text}`,
      9000
    );
    return json(d);
  }

  if (type === 'mindmap') {
    const text = gatherText(content, 160000);
    const d = await ask(
      s,
      'You turn documents into clear hierarchical mind maps. Return only JSON.',
      `Build a mind map of the sources as a tree. Language: ${langName}.${extra}
${ground}
Levels: root (the whole notebook) → 5-12 main branches (e.g. chapters / main themes, in the order they appear) → 2-6 sub-topics each → 1-5 key points each → optionally a "detail": one or two lines of supporting content from the source.
Return JSON: {"title":"root title","children":[{"title":"...","children":[{"title":"...","children":[{"title":"key point","detail":"1-2 lines from the source"}]}]}]}
Keep every title short (max 8 words).
SOURCES:
${text}`,
      10000
    );
    return json(d);
  }

  if (type === 'slides') {
    const count = Math.min(Math.max(Number(options.count) || 10, 5), 20);
    const text = gatherText(content, 140000);
    const d = await ask(
      s,
      'You are a presentation designer who writes crisp, professional slide decks. Return only JSON.',
      `Create a ${count}-slide presentation from the sources. Language: ${langName}. Audience/tone: ${options.tone || 'professional business audience'}.${extra}
${ground}
Return JSON:
{"title":"deck title","subtitle":"one line",
 "slides":[{"layout":"title|section|bullets|two_column|stats|chart|quote|closing",
   "title":"...","subtitle":"...",
   "bullets":["max 5, each max 14 words"],
   "left":{"heading":"...","bullets":["..."]},"right":{"heading":"...","bullets":["..."]},
   "stats":[{"value":"exact number from source","label":"..."}],
   "chart":{"type":"bar|pie|line","labels":["..."],"values":[1,2],"series":"name"},
   "quote":"...","by":"...",
   "notes":"speaker notes, 2-3 sentences"}]}
Slide 1 = title, last = closing (key takeaways / thank you). Use stats/chart layouts only with real numbers from the sources. Vary layouts.
SOURCES:
${text}`,
      9000
    );
    return json(d);
  }

  throw httpError('Unknown generation type', 400);
});
