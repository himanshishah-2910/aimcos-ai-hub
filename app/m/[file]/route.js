import { rpc } from '@/lib/server';

export const dynamic = 'force-dynamic';

// Public image link for social posts: /m/<id>.jpg
export async function GET(req, { params }) {
  const { file } = await params;
  const id = String(file || '').replace(/\.[a-z0-9]+$/i, '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  try {
    const m = await rpc('ah_media_get', { rid: id });
    if (!m?.b64) return new Response('Not found', { status: 404 });
    const buf = Buffer.from(m.b64, 'base64');
    return new Response(buf, {
      headers: {
        'Content-Type': m.mime || 'image/jpeg',
        'Content-Length': String(buf.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

export const HEAD = GET;
