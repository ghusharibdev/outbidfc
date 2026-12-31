import { Hono } from 'hono';
import { getModeMeta, getPoolById, getPoolSummaries } from '../data/pools';
import {
  renderBlogIndexPage,
  renderBlogPostPage,
  renderHomePage,
  renderModePage,
  renderNotFoundPage,
  renderProPage,
  renderRobotsTxt,
  renderRoomPage,
  renderSitemapXml,
} from './pages';
import { parseCustomPlayers } from '../shared/config';
import type { ClientCreateRoomPayload, GameMode, PlayerCard } from '../shared/types';

export { AuctionRoom } from './auction-room';

const ROOM_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += ROOM_CHARSET[bytes[i] % ROOM_CHARSET.length];
  }
  return code;
}

const app = new Hono<{ Bindings: Env }>();

// SEO & SSR Pages
app.get('/', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderHomePage(origin));
});

app.get('/fc-mobile', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderModePage(origin, 'fc-mobile'));
});

app.get('/fc-27', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderModePage(origin, 'fc-27'));
});

app.get('/room/:code', (c) => {
  const origin = new URL(c.req.url).origin;
  const code = c.req.param('code').toUpperCase();
  return c.html(renderRoomPage(origin, code));
});

app.get('/blog', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderBlogIndexPage(origin));
});

app.get('/blog/:slug', (c) => {
  const origin = new URL(c.req.url).origin;
  const html = renderBlogPostPage(origin, c.req.param('slug'));
  if (!html) return c.text('Article not found', 404);
  return c.html(html);
});

app.get('/pro', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderProPage(origin, c.env.PRO_CHECKOUT_URL ?? ''));
});

app.get('/sitemap.xml', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.body(renderSitemapXml(origin), 200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
});

app.get('/robots.txt', (c) => {
  const origin = new URL(c.req.url).origin;
  return c.text(renderRobotsTxt(origin), 200, {
    'Cache-Control': 'public, max-age=3600',
  });
});

// JSON APIs
app.get('/api/health', (c) => {
  return c.json({ ok: true, service: c.env.SITE_NAME ?? 'OutbidFC', ts: Date.now() });
});

app.get('/api/pools', (c) => {
  return c.json({
    fcMobile: {
      meta: getModeMeta('fc-mobile'),
      pools: getPoolSummaries('fc-mobile'),
    },
    fc27: {
      meta: getModeMeta('fc-27'),
      pools: getPoolSummaries('fc-27'),
    },
  });
});

app.get('/api/pools/:mode', (c) => {
  const rawMode = c.req.param('mode');
  if (rawMode !== 'fc-mobile' && rawMode !== 'fc-27') {
    const single = getPoolById(rawMode);
    if (!single) return c.json({ error: 'Pool not found' }, 404);
    return c.json(single);
  }
  const mode = rawMode as GameMode;
  return c.json({
    meta: getModeMeta(mode),
    pools: getPoolSummaries(mode),
  });
});

app.post('/api/pools/validate', async (c) => {
  const body = (await c.req.json()) as { raw?: string };
  const result = parseCustomPlayers(body.raw ?? '');
  if (result.error) {
    return c.json({ ok: false, error: result.error }, 400);
  }
  return c.json({ ok: true, count: result.players.length, sample: result.players.slice(0, 6) });
});

app.post('/api/rooms', async (c) => {
  try {
    const body = (await c.req.json()) as ClientCreateRoomPayload & { rawCustomPool?: string };
    let customPlayers: PlayerCard[] = Array.isArray(body.customPlayers)
      ? body.customPlayers.slice(0, 120)
      : [];

    if (body.rawCustomPool && body.rawCustomPool.trim().length > 0) {
      const parsed = parseCustomPlayers(body.rawCustomPool);
      if (parsed.error) {
        return c.json({ error: parsed.error }, 400);
      }
      customPlayers = parsed.players;
    }

    let lastStatus = 500;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const code = generateRoomCode();
      const stub = c.env.AUCTION_ROOMS.getByName(code);
      const res = await stub.fetch('https://internal/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          hostName: body.hostName ?? 'Host',
          config: body.config ?? {},
          customPlayers,
        }),
      });
      if (res.status === 409) {
        lastStatus = 409;
        continue;
      }
      const data = await res.json();
      return c.json(data, res.status as 200 | 400 | 500);
    }
    return c.json({ error: 'Could not allocate unique room code', status: lastStatus }, 500);
  } catch (err) {
    console.error(JSON.stringify({ event: 'create_room_error', error: String(err) }));
    return c.json({ error: 'Invalid room creation payload' }, 400);
  }
});

app.get('/api/rooms/:code/state', async (c) => {
  const code = c.req.param('code').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) {
    return c.json({ error: 'Invalid room code' }, 400);
  }
  const stub = c.env.AUCTION_ROOMS.getByName(code);
  const res = await stub.fetch('https://internal/state');
  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: { 'Content-Type': 'application/json' },
  });
});

app.get('/api/rooms/:code/ws', async (c) => {
  const code = c.req.param('code').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 8) {
    return c.text('Invalid room code', 400);
  }
  const stub = c.env.AUCTION_ROOMS.getByName(code);
  return stub.fetch(c.req.raw);
});

app.notFound((c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderNotFoundPage(origin), 404);
});

export default app;
