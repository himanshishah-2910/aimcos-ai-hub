import { api, json, body } from '@/lib/server';
import { chatJSON } from '@/lib/ai';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { role, level = 'Mid level', parameters = [], prompt = '', count = 6 } = await body(req);
  if (!role) return json({ error: 'Please enter a role' }, 400);
  const s = await ctx.settings();
  const n = Math.min(Math.max(Number(count) || 6, 3), 15);
  const data = await chatJSON(
    s,
    'You are an expert HR interviewer who designs structured interview question banks. Return only JSON.',
    `Create a question bank of ${n} interview questions for the role "${role}" (${level}).
Evaluation parameters: ${parameters.join(', ') || 'Communication, Subject Knowledge, Problem Solving, Confidence, Attitude'}.
Extra instructions from the interviewer: ${prompt || 'none'}.
Mix: 1 warm-up/introduction, role-specific knowledge, 1-2 practical scenario questions, 1 attitude/behaviour question. Questions must be answerable verbally in under 1 minute.
JSON format: {"questions":[{"q":"question text in English","parameter":"which parameter it tests","ideal":"one line on what a good answer contains"}]}`
  );
  return json({ questions: (data.questions || []).slice(0, n) });
});
