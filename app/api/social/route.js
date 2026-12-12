import { api, json, body, rpc } from '@/lib/server';
import { bufferOverview, bufferPosts, bufferCreatePost } from '@/lib/buffer';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export const POST = api(async (req, ctx) => {
  const b = await body(req);
  const s = await ctx.settings();

  if (b.op === 'overview') return json(await bufferOverview(s));

  if (b.op === 'posts') {
    const o = await bufferOverview(s);
    const posts = await bufferPosts(s, o.organization.id, b.status);
    return json({ posts });
  }

  if (b.op === 'publish') {
    const { channelIds = [], captions = {}, text = '', imageUrl, altText, mode = 'shareNow', dueAt, draft } = b;
    if (!channelIds.length) return json({ error: 'Select at least one channel' }, 400);
    const o = await bufferOverview(s);
    const results = [];
    for (const id of channelIds) {
      const channel = o.channels.find((c) => c.id === id);
      if (!channel) {
        results.push({ channelId: id, ok: false, error: 'Channel not found in Buffer' });
        continue;
      }
      if (channel.service === 'instagram' && !imageUrl) {
        results.push({ channelId: id, service: channel.service, ok: false, error: 'Instagram needs an image' });
        continue;
      }
      try {
        const r = await bufferCreatePost(s, { channel, text: captions[id] ?? text, imageUrl, altText, mode, dueAt, draft });
        results.push({ channelId: id, service: channel.service, name: channel.displayName || channel.name, ...r });
      } catch (e) {
        results.push({ channelId: id, service: channel.service, name: channel.displayName || channel.name, ok: false, error: e.message });
      }
    }
    await rpc('ah_rec_save', {
      t: ctx.token,
      k: 'social_post',
      rid: null,
      d: { text, captions, imageUrl, mode, dueAt: dueAt || null, results, at: new Date().toISOString() },
    }).catch(() => {});
    return json({ results });
  }

  return json({ error: 'Unknown action' }, 400);
});
