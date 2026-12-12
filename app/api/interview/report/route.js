import { api, json, body } from '@/lib/server';
import { chatJSON } from '@/lib/ai';

export const maxDuration = 90;

export const POST = api(async (req, ctx) => {
  const { setup = {}, messages = [] } = await body(req);
  const s = await ctx.settings();
  const transcript = messages
    .map((m) => `${m.role === 'assistant' ? 'Interviewer' : 'Candidate'}: ${m.content}`)
    .join('\n');
  if (!messages.some((m) => m.role === 'user'))
    return json({ error: 'The candidate did not answer anything yet — no report can be made' }, 400);
  const params = setup.parameters?.length
    ? setup.parameters
    : ['Communication', 'Subject Knowledge', 'Problem Solving', 'Confidence', 'Attitude'];
  const report = await chatJSON(
    s,
    'You are a senior, fair and strict HR evaluator. You write clear interview assessment reports in English. Judge only from the transcript. Return only JSON.',
    `Role: ${setup.role} (${setup.level || ''}). Candidate: ${setup.candidate || 'Candidate'}.
Evaluation parameters: ${params.join(', ')}.
Interviewer's notes / criteria: ${setup.prompt || 'none'}
Transcript (may be in English, Hindi or Gujarati):
${transcript}

Return JSON:
{"overall_score": 0-100,
 "recommendation": "Strong Hire" | "Hire" | "Consider" | "Not Suitable",
 "summary": "3-4 sentence overall assessment",
 "parameters": [{"name": "...", "score": 1-10, "comment": "one line evidence-based"}],
 "strengths": ["..."], "improvements": ["..."],
 "qa": [{"question": "...", "answer_summary": "...", "rating": 1-5}],
 "knowledge_level": "Beginner" | "Intermediate" | "Advanced" | "Expert",
 "communication_language": "languages the candidate used"}
Give one entry in "parameters" for every evaluation parameter listed above, in the same order.`
  );
  return json({ report });
});
