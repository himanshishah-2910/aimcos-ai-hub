import { api, json, body } from '@/lib/server';
import { chat, LANG_NAMES } from '@/lib/ai';
import { httpError } from '@/lib/server';

export const maxDuration = 60;

export const POST = api(async (req, ctx) => {
  const { brief = '', tone = 'Professional & engaging', lang = 'en', imageUrl, platforms = ['instagram', 'linkedin', 'twitter'] } = await body(req);
  if (!brief && !imageUrl) return json({ error: 'Upload an image or write what the post is about' }, 400);
  const s = await ctx.settings();
  const content = [
    {
      type: 'text',
      text: `Write social media captions for ${s.company_name || 'AIMCOS'} (AI Implementation & Consultancy Services, Vadodara, India).
Post topic / brief: ${brief || '(use the image)'}
Tone: ${tone}. Language: ${LANG_NAMES[lang] || 'English'}.
Platforms: ${platforms.join(', ')}.
Rules:
- instagram: hook in the first line, 80-150 words, short paragraphs, 2-4 emojis max, a clear call to action, then 8-12 relevant hashtags on the last line.
- linkedin: professional, insight-led, 90-180 words, short lines, 1 question to drive comments, 3-5 hashtags at the end.
- twitter: MUST be under 260 characters including 1-2 hashtags.
- facebook (if asked): friendly, 50-100 words.
- Never invent statistics or client names.
${imageUrl ? 'Look at the attached image and make the captions match it (read any text in the image).' : ''}
Return JSON: {"instagram":"...","linkedin":"...","twitter":"...","facebook":"...","alt_text":"one-line description of the image for accessibility"}`,
    },
  ];
  if (imageUrl) content.push({ type: 'image_url', image_url: { url: imageUrl, detail: 'low' } });
  const m = await chat(s, [{ role: 'user', content }], { json: true, temperature: 0.7, max_tokens: 1500 });
  let d;
  try {
    d = JSON.parse(m.content);
  } catch {
    throw httpError('AI returned an unreadable answer, please try again', 502);
  }
  return json(d);
});
