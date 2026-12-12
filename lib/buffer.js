import { httpError } from './server';

const ENDPOINT = 'https://api.buffer.com';

export async function bufferQL(s, query, variables = {}) {
  const key = (s.buffer_key || '').trim();
  if (!key) throw httpError('Buffer API key missing — add it in Settings → Buffer', 400);
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 429) {
    const wait = r.headers.get('retry-after');
    throw httpError(`Buffer rate limit reached — try again ${wait ? `in ${wait} seconds` : 'a little later'}`, 429);
  }
  if (r.status === 401 || r.status === 403) throw httpError('Buffer rejected the API key — check it in Settings → Buffer', 400);
  if (d.errors?.length) throw httpError('Buffer: ' + d.errors.map((e) => e.message).join('; '), 502);
  if (!r.ok) throw httpError(`Buffer error (${r.status})`, 502);
  return d.data;
}

export async function bufferOverview(s) {
  const a = await bufferQL(s, `query { account { id email name timezone organizations { id name } } }`);
  const orgs = a.account?.organizations || [];
  const org = orgs.find((o) => o.id === s.buffer_org_id) || orgs[0];
  if (!org) throw httpError('No organization found in this Buffer account', 400);
  const c = await bufferQL(
    s,
    `query Channels($input: ChannelsInput!) {
      channels(input: $input) { id name displayName service type avatar isDisconnected isLocked isQueuePaused timezone }
    }`,
    { input: { organizationId: org.id } }
  );
  return { account: { email: a.account.email, name: a.account.name, timezone: a.account.timezone }, organization: org, organizations: orgs, channels: c.channels || [] };
}

export async function bufferPosts(s, orgId, status) {
  const filter = {};
  if (status?.length) filter.status = status;
  const d = await bufferQL(
    s,
    `query Posts($input: PostsInput!) {
      posts(first: 30, input: $input) {
        edges { node { id text status dueAt sentAt createdAt channelId externalLink error { message } assets { source } } }
      }
    }`,
    { input: { organizationId: orgId, filter, sort: [{ field: 'dueAt', direction: 'desc' }, { field: 'createdAt', direction: 'desc' }] } }
  );
  return (d.posts?.edges || []).map((e) => e.node);
}

const CREATE = `mutation CreatePost($input: CreatePostInput!) {
  createPost(input: $input) {
    __typename
    ... on PostActionSuccess { post { id status dueAt externalLink } }
    ... on MutationError { message }
  }
}`;

export async function bufferCreatePost(s, { channel, text, imageUrl, altText, mode, dueAt, draft }) {
  const input = {
    channelId: channel.id,
    text: text || '',
    schedulingType: 'automatic',
    mode: mode || 'shareNow',
    assets: imageUrl ? [{ image: { url: imageUrl, metadata: { altText: altText || 'Post image' } } }] : [],
    source: 'aimcos-ai-hub',
  };
  if (mode === 'customScheduled' && dueAt) input.dueAt = dueAt;
  if (draft) input.saveToDraft = true;
  if (channel.service === 'instagram') input.metadata = { instagram: { type: 'post', shouldShareToFeed: true } };
  if (channel.service === 'facebook') input.metadata = { facebook: { type: 'post' } };
  const d = await bufferQL(s, CREATE, { input });
  const res = d.createPost || {};
  if (res.__typename !== 'PostActionSuccess') return { ok: false, error: res.message || res.__typename || 'Buffer refused the post' };
  return { ok: true, post: res.post };
}
