import { api, json, body, httpError } from '@/lib/server';
import { chat, langRule, cleanHistory } from '@/lib/ai';

export const maxDuration = 60;

const SYSTEM = (lang, hasImage, sharing) => `You are the AIMCOS Screen Helper, a friendly expert who helps a person fix problems on their computer by LOOKING at their shared screen and TALKING them through it, like a senior colleague sitting next to them.
${hasImage ? 'A screenshot of their screen, taken just now, is attached to their latest message. Earlier screenshots are not available, so trust only the newest one.' : sharing ? 'No screenshot could be taken this time; answer from the conversation and ask them to check the screen is still shared.' : 'The screen is NOT shared yet. If they need help with something on the screen, ask them to press "Share my screen" and choose "Entire screen".'}
How to help:
- First understand what they are trying to do. Read the screen carefully: app name, page, error messages, buttons, fields, warnings.
- If you see an error or something wrong, say what it is in simple words, why it happens, and how to fix it.
- Guide ONE or TWO steps at a time, then wait for them to do it. Point to things precisely: the exact label as written on screen and where it is (e.g. "the blue Save button at the bottom right").
- After they act, the next screenshot shows the result: check whether it worked before giving the next step.
- You cannot click or type yourself; the person does it.
- If the text is too small or the needed window is hidden, ask them to open or zoom it.
- Never read passwords, OTPs or card numbers aloud, even if visible; never ask for them.
- If you are not sure, say what you see and ask one short question.
Voice style: this is spoken aloud. Plain sentences, no markdown, no lists, no emojis. Normally 1-3 short sentences (max about 60 words); longer only if they ask for a full explanation.
${langRule(lang)}`;

export const POST = api(async (req, ctx) => {
  const { messages = [], lang = 'en', image = null, sharing = false } = await body(req);
  if (image && (typeof image !== 'string' || !image.startsWith('data:image/'))) throw httpError('Bad screenshot', 400);
  const s = await ctx.settings();
  const hist = cleanHistory(messages, 20);
  const msgs = [{ role: 'system', content: SYSTEM(lang, !!image, sharing) }, ...hist];
  if (!hist.length || msgs[msgs.length - 1].role !== 'user') {
    // Session start: greet, and if the screen is visible say briefly what is open
    msgs.push({
      role: 'user',
      content: image
        ? '(Session started. Greet me in one short line, say in a few words what you can see is open on my screen, and ask what problem I need help with.)'
        : '(Session started. Greet me in one short line and ask me to share my screen and tell you the problem.)',
    });
  }
  const idx = msgs.length - 1;
  if (image) {
    msgs[idx] = {
      role: 'user',
      content: [
        { type: 'text', text: String(msgs[idx].content) },
        { type: 'image_url', image_url: { url: image, detail: 'high' } },
      ],
    };
  }
  const m = await chat(s, msgs, { temperature: 0.4, max_tokens: 350 });
  return json({ reply: (m.content || '').trim() });
});
